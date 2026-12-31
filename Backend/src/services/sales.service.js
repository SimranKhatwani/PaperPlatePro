/**
 * @file Sales management service (Sales Orders & GST Sales Invoices)
 * Computes taxable amount, CGST/SGST (intra-state) or IGST (inter-state), and invoice balances.
 */
import { SalesOrder } from '../models/SalesOrder.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { Customer } from '../models/Customer.model.js';
import { FinishedGood } from '../models/FinishedGood.model.js';
import { WorkOrder } from '../models/WorkOrder.model.js';
import { Branch } from '../models/Branch.model.js';
import { Tenant } from '../models/Tenant.model.js';
import { Payment } from '../models/Payment.model.js';
import { ReturnDoc } from '../models/Return.model.js';
import { FinancialAdjustment } from '../models/FinancialAdjustment.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { generateDocumentNumber } from '../utils/docNumber.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round2, round3, toNumber } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
import { logAudit } from './auditLog.service.js';
import { getAvailableStock, validateInvoiceAgainstSalesOrder } from './quantityControl.service.js';

const getStateCode = (gstin) => {
  if (!gstin || typeof gstin !== 'string' || gstin.trim().length < 2) return null;
  const code = gstin.trim().slice(0, 2);
  return /^\d{2}$/.test(code) ? code : null;
};

// ---------------- Sales Orders ----------------
const buildSalesOrderItems = async (tenantId, items, session = null) => {
  const built = [];
  let totalAmount = 0;
  let hasPriceOverride = false;

  for (const item of items) {
    const fg = await FinishedGood.findOne({ tenant_id: tenantId, product_id: item.product_id })
      .session(session)
      .lean();
    if (!fg) throw new ApiError(404, `Finished good '${item.product_id}' not found.`);

    const masterSellingUnit = String(fg.selling_unit || fg.unit || 'PCS').trim().toUpperCase();
    const piecesPerPack =
      masterSellingUnit === 'PCS' ? 1 : Math.max(1, Math.floor(Number(fg.pieces_per_pack || 1)));
    const appliedUnit = String(item.unit || masterSellingUnit).trim().toUpperCase();
    const masterPrice = round2(toNumber(fg.price_per_unit));

    // Convert default rate cleanly so a PACK price is never mistakenly applied to individual PCS
    let expectedDefaultPrice = masterPrice;
    if (masterPrice > 0 && masterSellingUnit !== 'PCS' && appliedUnit === 'PCS' && piecesPerPack > 1) {
      expectedDefaultPrice = round2(masterPrice / piecesPerPack);
    }

    const rawPrice =
      item.unit_price !== undefined && item.unit_price !== null && item.unit_price !== ''
        ? round2(item.unit_price)
        : expectedDefaultPrice;

    if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
      throw new ApiError(
        400,
        `No selling price is configured for '${fg.product_name}'. Please enter a valid rate manually.`
      );
    }

    const qty = round3(item.ordered_qty);
    const discount = round2(Math.max(0, Number(item.discount_amount || 0)));
    const gross = round2(qty * rawPrice);
    if (discount > gross) {
      throw new ApiError(400, `Discount (${discount}) cannot exceed line gross amount (${gross}).`);
    }

    const gstRate = item.gst_rate !== undefined ? round2(item.gst_rate) : toNumber(fg.GST_rate);
    const lineTaxable = round2(gross - discount);
    const lineTotal = round2(lineTaxable * (1 + gstRate / 100));
    totalAmount = round2(totalAmount + lineTotal);

    const priceOverridden = expectedDefaultPrice > 0 && Math.abs(rawPrice - expectedDefaultPrice) > 0.005;
    if (priceOverridden) hasPriceOverride = true;

    built.push({
      product_id: fg.product_id,
      product_name: fg.product_name,
      unit: appliedUnit,
      selling_unit: masterSellingUnit,
      pieces_per_pack: piecesPerPack,
      ordered_qty: String(qty),
      processed_qty: '0',
      delivered_qty: '0',
      default_unit_price: String(expectedDefaultPrice),
      unit_price: String(rawPrice),
      price_overridden: priceOverridden,
      discount_amount: String(discount),
      gst_rate: String(gstRate),
      line_total: String(lineTotal),
    });
  }

  return { items: built, totalAmount, hasPriceOverride };
};

export const createSalesOrderService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const customer = await Customer.findOne({
      tenant_id: tenantId,
      customer_id: payload.customer_id,
      status: 'ACTIVE',
    })
      .session(session)
      .lean();
    if (!customer) throw new ApiError(404, 'Active customer not found.');

    const { items, totalAmount, hasPriceOverride } = await buildSalesOrderItems(tenantId, payload.items_embedded, session);
    const orderNumber = await generateDocumentNumber(SalesOrder, {
      tenantId,
      field: 'order_number',
      prefix: 'SO',
      session,
    });

    const [so] = await SalesOrder.create(
      [
        {
          sales_order_id: generateId('SO'),
          tenant_id: tenantId,
          branch_id: branchId,
          customer_id: customer.customer_id,
          order_number: orderNumber,
          order_date: payload.order_date ? new Date(payload.order_date) : new Date(),
          expected_delivery_date: payload.expected_delivery_date ? new Date(payload.expected_delivery_date) : null,
          items_embedded: items,
          total_amount: String(totalAmount),
          status: 'DRAFT',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'SALES_ORDER', recordId: so.sales_order_id, session });
    if (hasPriceOverride) {
      await logAudit({ tenantId, userId: actorUserId, action: 'PRICE_OVERRIDE', module: 'SALES_ORDER', recordId: so.sales_order_id, session });
    }
    return so.toJSON();
  });
};

export const listSalesOrdersService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-order_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.customer_id) filter.customer_id = String(query.customer_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [items, total] = await Promise.all([
    SalesOrder.find(filter).sort(sort).skip(skip).limit(limit),
    SalesOrder.countDocuments(filter),
  ]);

  // Auto-reconcile any CONFIRMED / IN_PRODUCTION orders whose Work Orders are already completed or packed
  const candidateIds = items
    .filter((d) => ['CONFIRMED', 'IN_PRODUCTION'].includes(d.status))
    .map((d) => d.sales_order_id);

  if (candidateIds.length > 0) {
    const wos = await WorkOrder.find({
      tenant_id: tenantId,
      sales_order_id: { $in: candidateIds },
      status: { $ne: 'CANCELLED' },
    }).lean();

    const wosBySo = new Map();
    for (const w of wos) {
      if (!wosBySo.has(w.sales_order_id)) wosBySo.set(w.sales_order_id, []);
      wosBySo.get(w.sales_order_id).push(w);
    }

    const toFinish = [];
    for (const so of items) {
      if (!['CONFIRMED', 'IN_PRODUCTION'].includes(so.status)) continue;
      const linked = wosBySo.get(so.sales_order_id) || [];
      if (linked.length === 0) continue;

      const totalOrdered = round3(
        (so.items_embedded || []).reduce((s, i) => s + toNumber(i.ordered_qty), 0)
      );
      const totalPacked = round3(
        linked.reduce(
          (s, w) =>
            s + (w.production_items_embedded || []).reduce((ps, pi) => ps + toNumber(pi.packed_qty), 0),
          0
        )
      );
      const hasCompleted = linked.some((w) => w.status === 'COMPLETED');
      const allPackedOrCompleted =
        totalPacked > 0 && linked.every((w) => ['PACKAGING', 'COMPLETED'].includes(w.status));

      if (hasCompleted || (totalOrdered > 0 && totalPacked >= totalOrdered - 0.001) || allPackedOrCompleted) {
        so.status = 'FINISHED';
        toFinish.push(so.sales_order_id);
      }
    }

    if (toFinish.length > 0) {
      await SalesOrder.updateMany(
        { tenant_id: tenantId, sales_order_id: { $in: toFinish }, status: { $in: ['CONFIRMED', 'IN_PRODUCTION'] } },
        { $set: { status: 'FINISHED' } }
      );
    }
  }

  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

export const getSalesOrderByIdService = async (tenantId, salesOrderId, authContext = null) => {
  const so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: salesOrderId });
  if (!so) throw new ApiError(404, 'Sales order not found.');
  if (authContext) assertBranchAccess(authContext, so.branch_id, 'sales order');
  return so.toJSON();
};

export const confirmSalesOrderService = async (tenantId, salesOrderId, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: salesOrderId }).session(session);
    if (!so) throw new ApiError(404, 'Sales order not found.');
    if (authContext) assertBranchAccess(authContext, so.branch_id, 'sales order');
    if (so.status !== 'DRAFT') throw new ApiError(409, `Cannot confirm order in '${so.status}' status.`);
    so.status = 'CONFIRMED';
    await so.save(sessionOpt(session));

    // Auto-create a PENDING Work Order so the approved Sales Order appears immediately in Production -> Pending for Production
    const existingWo = await WorkOrder.findOne({
      tenant_id: tenantId,
      sales_order_id: so.sales_order_id,
    })
      .session(session)
      .lean();

    if (!existingWo && Array.isArray(so.items_embedded) && so.items_embedded.length > 0) {
      const productionItems = [];
      const bomSnapshot = [];
      let totalPlanned = 0;

      for (const item of so.items_embedded) {
        const fg = await FinishedGood.findOne({ tenant_id: tenantId, product_id: item.product_id })
          .session(session)
          .lean();
        if (!fg) continue;
        const orderedQty = round3(toNumber(item.ordered_qty));
        const availableFgStock = await getAvailableStock(tenantId, so.branch_id, 'FINISHED_GOOD', fg.product_id, { session });
        const plannedQty = round3(Math.max(0, orderedQty - availableFgStock));
        if (plannedQty <= 0.001) continue; // Existing inventory fulfills this line; no production required
        totalPlanned = round3(totalPlanned + plannedQty);

        productionItems.push({
          product_id: fg.product_id,
          product_name: fg.product_name,
          unit: fg.unit,
          planned_qty: String(plannedQty),
          produced_qty: '0',
          packed_qty: '0',
        });

        for (const bomEntry of fg.BOM_embedded || []) {
          const qtyPerUnit = toNumber(bomEntry.quantity_per_unit);
          const wastagePct = toNumber(bomEntry.wastage_percent);
          const reqQty = round3(plannedQty * qtyPerUnit * (1 + wastagePct / 100));
          bomSnapshot.push({
            product_id: fg.product_id,
            material_id: bomEntry.material_id,
            material_name: bomEntry.material_name,
            quantity_per_unit: String(qtyPerUnit),
            unit: bomEntry.unit,
            wastage_percent: String(wastagePct),
            required_qty: String(reqQty),
          });
        }
      }

      if (productionItems.length > 0) {
        const woNumber = await generateDocumentNumber(WorkOrder, {
          tenantId,
          field: 'work_order_number',
          prefix: 'WO',
          session,
        });
        const [wo] = await WorkOrder.create(
          [
            {
              work_order_id: generateId('WO'),
              tenant_id: tenantId,
              branch_id: so.branch_id,
              sales_order_id: so.sales_order_id,
              work_order_number: woNumber,
              production_items_embedded: productionItems,
              BOM_snapshot_embedded: bomSnapshot,
              planned_qty: String(totalPlanned),
              status: 'PENDING',
            },
          ],
          sessionOpt(session)
        );
        await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'WORK_ORDER', recordId: wo.work_order_id, session });
      }
    }

    await logAudit({ tenantId, userId: actorUserId, action: 'CONFIRM', module: 'SALES_ORDER', recordId: salesOrderId, session });
    return so.toJSON();
  });
};

export const updateSalesOrderService = async (tenantId, salesOrderId, payload, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: salesOrderId }).session(session);
    if (!so) throw new ApiError(404, 'Sales order not found.');
    if (authContext) assertBranchAccess(authContext, so.branch_id, 'sales order');
    if (['CANCELLED', 'DELIVERED'].includes(so.status)) {
      throw new ApiError(409, `Cannot edit sales order in '${so.status}' status.`);
    }

    if (payload.customer_id) {
      const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: payload.customer_id })
        .session(session)
        .lean();
      if (!customer) throw new ApiError(404, 'Customer not found.');
      so.customer_id = customer.customer_id;
    }

    if (payload.order_date) so.order_date = new Date(payload.order_date);
    if (payload.expected_delivery_date !== undefined) {
      so.expected_delivery_date = payload.expected_delivery_date
        ? new Date(payload.expected_delivery_date)
        : null;
    }

    if (Array.isArray(payload.items_embedded) && payload.items_embedded.length > 0) {
      const { items, totalAmount, hasPriceOverride } = await buildSalesOrderItems(tenantId, payload.items_embedded, session);
      so.items_embedded = items;
      so.total_amount = String(totalAmount);
      so.markModified('items_embedded');
    }

    await so.save(sessionOpt(session));
    await logAudit({ tenantId, userId: actorUserId, action: 'UPDATE', module: 'SALES_ORDER', recordId: salesOrderId, session });
    return so.toJSON();
  });
};

export const cancelSalesOrderService = async (tenantId, salesOrderId, actorUserId, authContext = null) => {
  const so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: salesOrderId });
  if (!so) throw new ApiError(404, 'Sales order not found.');
  if (authContext) assertBranchAccess(authContext, so.branch_id, 'sales order');
  if (['DELIVERED', 'CANCELLED'].includes(so.status)) {
    throw new ApiError(409, `Cannot cancel order in '${so.status}' status.`);
  }
  so.status = 'CANCELLED';
  await so.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'CANCEL', module: 'SALES_ORDER', recordId: salesOrderId });
  return so.toJSON();
};

// ---------------- Sales Invoices ----------------
export const getInvoiceOutstanding = async (tenantId, invoiceId, session = null) => {
  const invoice = await SalesInvoice.findOne({ tenant_id: tenantId, invoice_id: invoiceId })
    .session(session)
    .lean();
  if (!invoice) throw new ApiError(404, 'Sales invoice not found.');

  const paymentsAgg = Payment.aggregate([
    { $match: { tenant_id: tenantId, status: 'POSTED', 'allocations_embedded.document_id': invoiceId } },
    { $unwind: '$allocations_embedded' },
    { $match: { 'allocations_embedded.document_id': invoiceId, 'allocations_embedded.document_type': 'SALES_INVOICE' } },
    { $group: { _id: null, total: { $sum: '$allocations_embedded.allocated_amount' } } },
  ]);
  if (session) paymentsAgg.session(session);
  const paidRes = await paymentsAgg;
  const paid = paidRes.length ? toNumber(paidRes[0].total) : 0;

  const returnsQuery = ReturnDoc.find({
    tenant_id: tenantId,
    return_type: 'SALES_RETURN',
    source_type: 'SALES_INVOICE',
    source_id: invoiceId,
    status: { $in: ['APPROVED', 'COMPLETED'] },
  }).lean();
  if (session) returnsQuery.session(session);
  const returns = await returnsQuery;
  const returned = returns.reduce((s, r) => s + toNumber(r.total_amount), 0);

  // Include posted invoice-linked financial adjustments
  const adjQuery = FinancialAdjustment.find({
    tenant_id: tenantId,
    reference_type: 'SALES_INVOICE',
    reference_id: invoiceId,
    adjustment_type: { $in: ['CUSTOMER_DEBIT', 'CUSTOMER_CREDIT'] },
    status: 'POSTED',
  }).lean();
  if (session) adjQuery.session(session);
  const adjustments = await adjQuery;
  const debitAdj = adjustments
    .filter((a) => a.adjustment_type === 'CUSTOMER_DEBIT')
    .reduce((s, a) => s + toNumber(a.amount), 0);
  const creditAdj = adjustments
    .filter((a) => a.adjustment_type === 'CUSTOMER_CREDIT')
    .reduce((s, a) => s + toNumber(a.amount), 0);

  const grandTotal = toNumber(invoice.grand_total);
  return {
    grand_total: round2(grandTotal),
    paid_amount: round2(paid),
    returned_amount: round2(returned),
    debit_adjustments: round2(debitAdj),
    credit_adjustments: round2(creditAdj),
    outstanding_amount: round2(Math.max(0, grandTotal + debitAdj - paid - returned - creditAdj)),
  };
};

export const createSalesInvoiceService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const customer = await Customer.findOne({
      tenant_id: tenantId,
      customer_id: payload.customer_id,
    })
      .session(session)
      .lean();
    if (!customer) throw new ApiError(404, 'Customer not found.');

    const [branch, tenant] = await Promise.all([
      Branch.findOne({ tenant_id: tenantId, branch_id: branchId }).session(session).lean(),
      Tenant.findOne({ tenant_id: tenantId }).session(session).lean(),
    ]);

    const sellerState = getStateCode(branch?.GSTIN || tenant?.GSTIN);
    const buyerState = getStateCode(customer.GSTIN);
    const isInterState =
      payload.is_inter_state !== undefined
        ? Boolean(payload.is_inter_state)
        : Boolean(sellerState && buyerState && sellerState !== buyerState);

    if (payload.sales_order_id) {
      const so = await SalesOrder.findOne({
        tenant_id: tenantId,
        branch_id: branchId,
        sales_order_id: payload.sales_order_id,
      })
        .session(session)
        .lean();
      if (!so) throw new ApiError(404, 'Sales order not found in this branch.');
      if (so.status === 'CANCELLED') {
        throw new ApiError(409, `Cannot generate invoice for a CANCELLED sales order ('${so.order_number}').`);
      }
      await validateInvoiceAgainstSalesOrder(tenantId, so, payload.items_embedded, { session });
    }

    const builtItems = [];
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let grandTotal = 0;

    for (const item of payload.items_embedded) {
      const fg = await FinishedGood.findOne({ tenant_id: tenantId, product_id: item.product_id })
        .session(session)
        .lean();
      if (!fg) throw new ApiError(404, `Finished good '${item.product_id}' not found.`);

      const qty = round3(item.quantity);
      const price = round2(item.unit_price);
      const gstRate = item.gst_rate !== undefined ? round2(item.gst_rate) : toNumber(fg.GST_rate);
      const taxable = round2(qty * price);
      const taxAmount = round2((taxable * gstRate) / 100);
      const cgst = isInterState ? 0 : round2(taxAmount / 2);
      const sgst = isInterState ? 0 : round2(taxAmount - cgst);
      const igst = isInterState ? taxAmount : 0;
      const lineTotal = round2(taxable + cgst + sgst + igst);

      totalTaxable = round2(totalTaxable + taxable);
      totalCgst = round2(totalCgst + cgst);
      totalSgst = round2(totalSgst + sgst);
      totalIgst = round2(totalIgst + igst);
      grandTotal = round2(grandTotal + lineTotal);

      builtItems.push({
        product_id: fg.product_id,
        product_name: fg.product_name,
        HSN: fg.HSN || '',
        unit: fg.unit,
        quantity: String(qty),
        unit_price: String(price),
        taxable_amount: String(taxable),
        gst_rate: String(gstRate),
        cgst: String(cgst),
        sgst: String(sgst),
        igst: String(igst),
        line_total: String(lineTotal),
      });
    }

    const invoiceNumber = await generateDocumentNumber(SalesInvoice, {
      tenantId,
      field: 'invoice_number',
      prefix: 'INV',
      session,
    });

    const [invoice] = await SalesInvoice.create(
      [
        {
          invoice_id: generateId('INV'),
          tenant_id: tenantId,
          branch_id: branchId,
          customer_id: customer.customer_id,
          sales_order_id: payload.sales_order_id || null,
          invoice_number: invoiceNumber,
          invoice_date: payload.invoice_date ? new Date(payload.invoice_date) : new Date(),
          items_embedded: builtItems,
          taxable_amount: String(totalTaxable),
          CGST: String(totalCgst),
          SGST: String(totalSgst),
          IGST: String(totalIgst),
          grand_total: String(grandTotal),
          status: payload.post_immediately ? 'POSTED' : 'DRAFT',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'SALES_INVOICE', recordId: invoice.invoice_id, session });
    return invoice.toJSON();
  });
};

export const postSalesInvoiceService = async (tenantId, invoiceId, actorUserId, authContext = null) => {
  const invoice = await SalesInvoice.findOne({ tenant_id: tenantId, invoice_id: invoiceId });
  if (!invoice) throw new ApiError(404, 'Sales invoice not found.');
  if (authContext) assertBranchAccess(authContext, invoice.branch_id, 'sales invoice');
  if (invoice.status !== 'DRAFT') {
    throw new ApiError(409, `Cannot post invoice in '${invoice.status}' status.`);
  }
  invoice.status = 'POSTED';
  await invoice.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'POST', module: 'SALES_INVOICE', recordId: invoiceId });
  return invoice.toJSON();
};

export const cancelSalesInvoiceService = async (tenantId, invoiceId, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const invoice = await SalesInvoice.findOne({ tenant_id: tenantId, invoice_id: invoiceId }).session(session);
    if (!invoice) throw new ApiError(404, 'Sales invoice not found.');
    if (authContext) assertBranchAccess(authContext, invoice.branch_id, 'sales invoice');
    if (invoice.status === 'CANCELLED') {
      throw new ApiError(409, 'Invoice is already cancelled.');
    }

    // Prevent cancelling invoices with active posted payments or approved returns
    if (invoice.status === 'POSTED') {
      const activePayment = await Payment.findOne({
        tenant_id: tenantId,
        status: 'POSTED',
        allocations_embedded: { $elemMatch: { document_type: 'SALES_INVOICE', document_id: invoiceId } },
      }).session(session).lean();
      if (activePayment) {
        throw new ApiError(409, 'Cannot cancel an invoice that has posted payment allocations. Cancel the payment first.');
      }
      const activeReturn = await ReturnDoc.findOne({
        tenant_id: tenantId,
        return_type: 'SALES_RETURN',
        source_type: 'SALES_INVOICE',
        source_id: invoiceId,
        status: { $in: ['APPROVED', 'COMPLETED'] },
      }).session(session).lean();
      if (activeReturn) {
        throw new ApiError(409, 'Cannot cancel an invoice that has approved sales returns.');
      }
    }

    invoice.status = 'CANCELLED';
    await invoice.save(sessionOpt(session));
    await logAudit({ tenantId, userId: actorUserId, action: 'CANCEL', module: 'SALES_INVOICE', recordId: invoiceId, session });
    return invoice.toJSON();
  });
};

export const listSalesInvoicesService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-invoice_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.customer_id) filter.customer_id = String(query.customer_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.from_date || query.to_date) {
    filter.invoice_date = {};
    if (query.from_date) filter.invoice_date.$gte = new Date(query.from_date);
    if (query.to_date) filter.invoice_date.$lte = new Date(query.to_date);
  }

  const [items, total] = await Promise.all([
    SalesInvoice.find(filter).sort(sort).skip(skip).limit(limit),
    SalesInvoice.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

export const getSalesInvoiceByIdService = async (tenantId, invoiceId, authContext = null) => {
  const invoice = await SalesInvoice.findOne({ tenant_id: tenantId, invoice_id: invoiceId });
  if (!invoice) throw new ApiError(404, 'Sales invoice not found.');
  if (authContext) assertBranchAccess(authContext, invoice.branch_id, 'sales invoice');
  const [balance, customer, branch, tenant, salesOrder] = await Promise.all([
    getInvoiceOutstanding(tenantId, invoiceId),
    Customer.findOne({ tenant_id: tenantId, customer_id: invoice.customer_id }).select('-_id').lean(),
    Branch.findOne({ tenant_id: tenantId, branch_id: invoice.branch_id }).select('-_id').lean(),
    Tenant.findOne({ tenant_id: tenantId }).select('tenant_id business_name phone GSTIN PAN status -_id').lean(),
    invoice.sales_order_id
      ? SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: invoice.sales_order_id }).select('sales_order_id order_number order_date status -_id').lean()
      : null,
  ]);
  return {
    invoice: invoice.toJSON(),
    balance,
    customer: customer || null,
    branch: branch || null,
    seller: tenant || null,
    sales_order: salesOrder || null,
  };
};
