/**
 * @file Purchase management service (Purchase Orders & GRN)
 * Tracks ordered/received/pending quantities and creates PENDING_QC rolls without posting available stock.
 */
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { Grn } from '../models/Grn.model.js';
import { Supplier } from '../models/Supplier.model.js';
import { RawMaterial } from '../models/RawMaterial.model.js';
import { Roll } from '../models/Roll.model.js';
import { StockLocation } from '../models/StockLocation.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { generateDocumentNumber } from '../utils/docNumber.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round2, round3, toNumber } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
import { logAudit } from './auditLog.service.js';
import { validatePoReceiptQuantity } from './quantityControl.service.js';
import { openTenantAttachmentStream, saveSupplierInvoiceFile } from '../utils/invoiceFileStorage.js';

const buildPoItems = async (tenantId, items, options = {}, session = null) => {
  const built = [];
  let subtotalAmount = 0;
  let weightedGstSum = 0;

  for (const item of items) {
    const material = await RawMaterial.findOne({
      tenant_id: tenantId,
      material_id: item.material_id,
    })
      .session(session)
      .lean();
    if (!material) {
      throw new ApiError(404, `Raw material '${item.material_id}' not found.`);
    }

    const qty = round3(item.ordered_qty);
    const price = round2(item.unit_price);
    const gstRate = options.gst_treatment === 'EXEMPT'
      ? 0
      : (item.gst_rate !== undefined ? round2(item.gst_rate) : toNumber(material.GST_rate));
    const lineTaxable = round2(qty * price);
    const lineTotal = round2(lineTaxable * (1 + gstRate / 100));
    subtotalAmount = round2(subtotalAmount + lineTaxable);
    weightedGstSum = round2(weightedGstSum + (lineTaxable * gstRate) / 100);

    built.push({
      material_id: material.material_id,
      material_name: material.material_name,
      unit: (item.unit || material.unit).trim().toUpperCase(),
      ordered_qty: String(qty),
      received_qty: '0',
      unit_price: String(price),
      gst_rate: String(gstRate),
      line_total: String(lineTotal),
    });
  }

  const discountType = options.discount_type === 'PERCENT' ? 'PERCENT' : 'FIXED';
  const discountVal = Math.max(0, Number(options.discount_value || 0));
  const discountAmount = discountType === 'PERCENT'
    ? round2((subtotalAmount * Math.min(discountVal, 100)) / 100)
    : round2(Math.min(discountVal, subtotalAmount));

  const taxableAmount = round2(Math.max(0, subtotalAmount - discountAmount));
  const gstRatio = subtotalAmount > 0 ? taxableAmount / subtotalAmount : 0;
  const gstAmount = options.gst_treatment === 'EXEMPT' ? 0 : round2(weightedGstSum * gstRatio);

  const extraCharges = round2(
    Number(options.freight_charges || 0) +
    Number(options.insurance_charges || 0) +
    Number(options.other_charges_amount || 0)
  );

  const preRoundTotal = round2(taxableAmount + gstAmount + extraCharges);
  const autoRoundOff = options.auto_round_off !== false;
  const finalTotal = autoRoundOff ? Math.round(preRoundTotal) : preRoundTotal;
  const roundOffAmount = round2(finalTotal - preRoundTotal);

  return {
    items: built,
    subtotalAmount,
    taxableAmount,
    gstAmount,
    roundOffAmount,
    totalAmount: finalTotal,
  };
};

export const createPurchaseOrderService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const supplier = await Supplier.findOne({
      tenant_id: tenantId,
      supplier_id: payload.supplier_id,
      status: 'ACTIVE',
    })
      .session(session)
      .lean();
    if (!supplier) {
      throw new ApiError(404, 'Active supplier not found.');
    }

    const calc = await buildPoItems(tenantId, payload.items_embedded, payload, session);
    const poNumber = await generateDocumentNumber(PurchaseOrder, {
      tenantId,
      field: 'po_number',
      prefix: 'PO',
      session,
    });

    const [po] = await PurchaseOrder.create(
      [
        {
          po_id: generateId('PO'),
          tenant_id: tenantId,
          branch_id: branchId,
          supplier_id: supplier.supplier_id,
          po_number: poNumber,
          po_date: payload.po_date ? new Date(payload.po_date) : new Date(),
          expected_delivery_date: payload.expected_delivery_date ? new Date(payload.expected_delivery_date) : null,
          delivery_location: String(payload.delivery_location || '').trim(),
          gst_treatment: payload.gst_treatment || 'TAXABLE',
          discount_type: payload.discount_type || 'FIXED',
          discount_value: Number(payload.discount_value || 0),
          freight_charges: Number(payload.freight_charges || 0),
          insurance_charges: Number(payload.insurance_charges || 0),
          other_charges_label: String(payload.other_charges_label || '').trim(),
          other_charges_amount: Number(payload.other_charges_amount || 0),
          auto_round_off: payload.auto_round_off !== false,
          items_embedded: calc.items,
          subtotal_amount: calc.subtotalAmount,
          taxable_amount: calc.taxableAmount,
          gst_amount: calc.gstAmount,
          round_off_amount: calc.roundOffAmount,
          total_amount: String(calc.totalAmount),
          status: 'DRAFT',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'PURCHASE_ORDER', recordId: po.po_id, session });
    return po.toJSON();
  });
};

export const listPurchaseOrdersService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-po_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.supplier_id) filter.supplier_id = String(query.supplier_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.from_date || query.to_date) {
    filter.po_date = {};
    if (query.from_date) filter.po_date.$gte = new Date(query.from_date);
    if (query.to_date) filter.po_date.$lte = new Date(query.to_date);
  }

  const [items, total] = await Promise.all([
    PurchaseOrder.find(filter).sort(sort).skip(skip).limit(limit),
    PurchaseOrder.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

export const getPurchaseOrderByIdService = async (tenantId, poId, authContext = null) => {
  const po = await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: poId });
  if (!po) throw new ApiError(404, 'Purchase order not found.');
  if (authContext) assertBranchAccess(authContext, po.branch_id, 'purchase order');
  const grns = await Grn.find({ tenant_id: tenantId, po_id: poId }).sort({ received_date: -1 });
  return { purchase_order: po.toJSON(), grns: grns.map((g) => g.toJSON()) };
};

export const updatePurchaseOrderService = async (tenantId, poId, payload, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const po = await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: poId }).session(session);
    if (!po) throw new ApiError(404, 'Purchase order not found.');
    if (authContext) assertBranchAccess(authContext, po.branch_id, 'purchase order');
    if (po.status !== 'DRAFT') {
      throw new ApiError(409, 'Only DRAFT purchase orders can be edited.');
    }

    if (payload.po_date) po.po_date = new Date(payload.po_date);
    if (payload.items_embedded) {
      const { items, totalAmount } = await buildPoItems(tenantId, payload.items_embedded, session);
      po.items_embedded = items;
      po.total_amount = String(totalAmount);
    }

    await po.save(sessionOpt(session));
    await logAudit({ tenantId, userId: actorUserId, action: 'UPDATE', module: 'PURCHASE_ORDER', recordId: poId, session });
    return po.toJSON();
  });
};

export const approvePurchaseOrderService = async (tenantId, poId, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const po = await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: poId }).session(session);
    if (!po) throw new ApiError(404, 'Purchase order not found.');
    if (authContext) assertBranchAccess(authContext, po.branch_id, 'purchase order');
    if (po.status !== 'DRAFT') {
      throw new ApiError(409, `Cannot approve purchase order in '${po.status}' status.`);
    }
    po.status = 'APPROVED';
    await po.save(sessionOpt(session));
    await logAudit({ tenantId, userId: actorUserId, action: 'APPROVE', module: 'PURCHASE_ORDER', recordId: poId, session });
    return po.toJSON();
  });
};

export const cancelPurchaseOrderService = async (tenantId, poId, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const po = await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: poId }).session(session);
    if (!po) throw new ApiError(404, 'Purchase order not found.');
    if (authContext) assertBranchAccess(authContext, po.branch_id, 'purchase order');
    if (['RECEIVED', 'CANCELLED'].includes(po.status)) {
      throw new ApiError(409, `Cannot cancel purchase order in '${po.status}' status.`);
    }
    const existingGrn = await Grn.findOne({ tenant_id: tenantId, po_id: poId, status: { $ne: 'CANCELLED' } }).session(session).lean();
    if (existingGrn) {
      throw new ApiError(409, 'Cannot cancel a purchase order that already has active GRNs.');
    }
    po.status = 'CANCELLED';
    await po.save(sessionOpt(session));
    await logAudit({ tenantId, userId: actorUserId, action: 'CANCEL', module: 'PURCHASE_ORDER', recordId: poId, session });
    return po.toJSON();
  });
};

// ---------------- Goods Receipt Note (GRN) ----------------
export const createGrnService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const po = await PurchaseOrder.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      po_id: payload.po_id,
    }).session(session);

    if (!po) throw new ApiError(404, 'Purchase order not found in this branch.');
    if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      throw new ApiError(409, `GRN can only be created for APPROVED or PARTIALLY_RECEIVED PO (current: ${po.status}).`);
    }

    const rawBillNo = String(payload.supplier_bill_number || '').trim();
    const normBillNo = rawBillNo.toLowerCase();

    // Cross-PO duplicate supplier invoice detection (normalized case + whitespace)
    const dupBill = await Grn.findOne({
      tenant_id: tenantId,
      status: { $ne: 'CANCELLED' },
      $or: [
        { po_id: po.po_id, supplier_bill_number: { $regex: `^${rawBillNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } },
        { supplier_id: po.supplier_id, supplier_bill_number_normalized: normBillNo },
      ],
    })
      .session(session)
      .lean();
    if (dupBill) {
      throw new ApiError(
        409,
        `Duplicate supplier bill number '${rawBillNo}' is already recorded on GRN '${dupBill.grn_number}'.`
      );
    }

    const grnNumber = await generateDocumentNumber(Grn, {
      tenantId,
      field: 'grn_number',
      prefix: 'GRN',
      session,
    });
    const grnId = generateId('GRN');

    const normalizedItems = [];
    const createdRolls = [];

    for (const reqItem of payload.received_items_embedded) {
      const receiveNow = round3(reqItem.received_qty);
      const { poLine, alreadyReceived } = await validatePoReceiptQuantity(
        tenantId,
        po,
        reqItem.material_id,
        receiveNow,
        { session }
      ).then((r) => ({ poLine: r.poLine, alreadyReceived: r.previouslyReceived }));

      if (reqItem.location_id) {
        const loc = await StockLocation.findOne({
          tenant_id: tenantId,
          branch_id: branchId,
          location_id: reqItem.location_id,
          is_active: true,
        })
          .session(session)
          .lean();
        if (!loc) {
          throw new ApiError(404, `Active stock location '${reqItem.location_id}' not found in branch.`);
        }
      }

      const rollNumbers = [];
      if (reqItem.is_roll_based && Array.isArray(reqItem.rolls) && reqItem.rolls.length > 0) {
        const totalRollWeight = round3(
          reqItem.rolls.reduce((s, r) => s + Number(r.received_weight || 0), 0)
        );
        if (Math.abs(totalRollWeight - receiveNow) > 0.01) {
          throw new ApiError(
            400,
            `Sum of roll weights (${totalRollWeight}) must match received_qty (${receiveNow}) for '${reqItem.material_id}'.`
          );
        }

        for (const rollInput of reqItem.rolls) {
          const rollNum = rollInput.roll_number.trim();
          const weight = round3(rollInput.received_weight);
          const [rollDoc] = await Roll.create(
            [
              {
                roll_id: generateId('ROL'),
                tenant_id: tenantId,
                branch_id: branchId,
                grn_id: grnId,
                material_id: reqItem.material_id,
                roll_number: rollNum,
                received_weight: String(weight),
                consumed_weight: '0',
                remaining_weight: String(weight),
                status: 'PENDING_QC', // Cannot be consumed until inbound QC approves
              },
            ],
            sessionOpt(session)
          );
          createdRolls.push(rollDoc.toJSON());
          rollNumbers.push(rollNum);
        }
      }

      poLine.received_qty = String(round3(alreadyReceived + receiveNow));
      normalizedItems.push({
        material_id: reqItem.material_id,
        material_name: poLine.material_name,
        unit: poLine.unit,
        received_qty: String(receiveNow),
        unit_price: String(toNumber(poLine.unit_price)),
        is_roll_based: Boolean(reqItem.is_roll_based),
        roll_numbers: rollNumbers,
        location_id: reqItem.location_id || '',
      });
    }

    const allReceived = po.items_embedded.every(
      (i) => toNumber(i.received_qty) >= toNumber(i.ordered_qty)
    );
    po.status = allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
    await po.save(sessionOpt(session));

    // IMPORTANT: Stock is NOT posted as available here; must pass inbound QC first.
    const [grn] = await Grn.create(
      [
        {
          grn_id: grnId,
          tenant_id: tenantId,
          branch_id: branchId,
          po_id: po.po_id,
          supplier_id: po.supplier_id,
          grn_number: grnNumber,
          received_date: payload.received_date ? new Date(payload.received_date) : new Date(),
          received_items_embedded: normalizedItems,
          supplier_bill_number: rawBillNo,
          supplier_bill_number_normalized: normBillNo,
          supplier_bill_date: new Date(payload.supplier_bill_date),
          bill_amount: String(round2(payload.bill_amount)),
          status: 'PENDING_QC',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'GRN', recordId: grn.grn_id, session });
    return { grn: grn.toJSON(), rolls_created: createdRolls, purchase_order_status: po.status };
  });
};

export const listGrnsService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-received_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.po_id) filter.po_id = String(query.po_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [items, total] = await Promise.all([
    Grn.find(filter).sort(sort).skip(skip).limit(limit),
    Grn.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

export const getGrnByIdService = async (tenantId, grnId, authContext = null) => {
  const grn = await Grn.findOne({ tenant_id: tenantId, grn_id: grnId });
  if (!grn) throw new ApiError(404, 'GRN not found.');
  if (authContext) assertBranchAccess(authContext, grn.branch_id, 'GRN');
  const rolls = await Roll.find({ tenant_id: tenantId, grn_id: grnId });
  return { grn: grn.toJSON(), rolls: rolls.map((r) => r.toJSON()) };
};

// ---------------- GRN Supplier Invoice Attachments ----------------
export const uploadGrnAttachmentService = async (tenantId, grnId, payload, actorUserId, authContext = null) => {
  const grn = await Grn.findOne({ tenant_id: tenantId, grn_id: grnId });
  if (!grn) throw new ApiError(404, 'GRN not found.');
  if (authContext) assertBranchAccess(authContext, grn.branch_id, 'GRN');

  const saved = await saveSupplierInvoiceFile({
    tenantId,
    originalName: payload.file_name,
    mimeType: payload.mime_type,
    base64Data: payload.content_base64,
  });

  const isReplace = Boolean(grn.supplier_invoice_attachment);
  if (isReplace) {
    grn.supplier_invoice_attachment_history.push(grn.supplier_invoice_attachment);
    grn.markModified('supplier_invoice_attachment_history');
  }

  grn.supplier_invoice_attachment = {
    ...saved,
    uploaded_at: new Date(),
    uploaded_by: actorUserId,
  };
  await grn.save();

  await logAudit({
    tenantId,
    userId: actorUserId,
    action: isReplace ? 'REPLACE_ATTACHMENT' : 'UPLOAD_ATTACHMENT',
    module: 'GRN',
    recordId: grnId,
  });

  return grn.toJSON();
};

export const getGrnAttachmentFileService = async (tenantId, grnId, actorUserId, authContext = null) => {
  const grn = await Grn.findOne({ tenant_id: tenantId, grn_id: grnId }).lean();
  if (!grn) throw new ApiError(404, 'GRN not found.');
  if (authContext) assertBranchAccess(authContext, grn.branch_id, 'GRN');
  if (!grn.supplier_invoice_attachment) {
    throw new ApiError(404, 'No supplier invoice attachment found for this GRN.');
  }

  const stream = await openTenantAttachmentStream(tenantId, grn.supplier_invoice_attachment.storage_key);
  await logAudit({
    tenantId,
    userId: actorUserId,
    action: 'VIEW_ATTACHMENT',
    module: 'GRN',
    recordId: grnId,
  });

  return {
    stream,
    attachment: grn.supplier_invoice_attachment,
  };
};

export const removeGrnAttachmentService = async (tenantId, grnId, actorUserId, authContext = null) => {
  const grn = await Grn.findOne({ tenant_id: tenantId, grn_id: grnId });
  if (!grn) throw new ApiError(404, 'GRN not found.');
  if (authContext) assertBranchAccess(authContext, grn.branch_id, 'GRN');
  if (!grn.supplier_invoice_attachment) {
    throw new ApiError(404, 'No supplier invoice attachment to remove.');
  }

  // Never silently delete previously uploaded files; preserve in history
  grn.supplier_invoice_attachment_history.push(grn.supplier_invoice_attachment);
  grn.markModified('supplier_invoice_attachment_history');
  grn.supplier_invoice_attachment = null;
  await grn.save();

  await logAudit({
    tenantId,
    userId: actorUserId,
    action: 'REMOVE_ATTACHMENT',
    module: 'GRN',
    recordId: grnId,
  });

  return grn.toJSON();
};
