/**
 * @file Returns service (Sales Returns & Purchase Returns)
 * Prevents over-returning against original SALES_INVOICE/GRN and posts stock movements on approval.
 */
import { ReturnDoc } from '../models/Return.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { Grn } from '../models/Grn.model.js';
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { generateDocumentNumber } from '../utils/docNumber.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round2, round3, toNumber } from '../utils/pagination.js';
import { postStockLedgerEntry } from './inventory.service.js';
import { logAudit } from './auditLog.service.js';

export const createReturnService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const returnType = payload.return_type.toUpperCase();
    let customerId = null;
    let supplierId = null;
    let sourceType = '';
    const sourceId = payload.source_id;

    const priorReturns = await ReturnDoc.find({
      tenant_id: tenantId,
      return_type: returnType,
      source_id: sourceId,
      status: { $ne: 'CANCELLED' },
    })
      .session(session)
      .lean();

    const priorQtyMap = new Map();
    for (const r of priorReturns) {
      for (const item of r.items_embedded || []) {
        priorQtyMap.set(item.item_id, round3((priorQtyMap.get(item.item_id) || 0) + toNumber(item.quantity)));
      }
    }

    const builtItems = [];
    let totalAmount = 0;

    if (returnType === 'SALES_RETURN') {
      sourceType = 'SALES_INVOICE';
      const invoice = await SalesInvoice.findOne({
        tenant_id: tenantId,
        branch_id: branchId,
        invoice_id: sourceId,
        status: 'POSTED',
      })
        .session(session)
        .lean();
      if (!invoice) throw new ApiError(404, 'Posted sales invoice not found in this branch.');
      customerId = invoice.customer_id;

      for (const item of payload.items_embedded) {
        const invLine = invoice.items_embedded.find((i) => i.product_id === item.item_id);
        if (!invLine) throw new ApiError(400, `Product '${item.item_id}' is not on invoice '${invoice.invoice_number}'.`);

        const eligible = round3(toNumber(invLine.quantity) - (priorQtyMap.get(item.item_id) || 0));
        const qty = round3(item.quantity);
        if (qty <= 0 || qty > eligible + 0.001) {
          throw new ApiError(409, `Return quantity (${qty}) exceeds eligible invoiced quantity (${eligible}) for '${item.item_id}'.`);
        }

        const price = item.unit_price !== undefined ? round2(item.unit_price) : toNumber(invLine.unit_price);
        const lineTotal = round2(qty * price);
        totalAmount = round2(totalAmount + lineTotal);

        builtItems.push({
          item_type: 'FINISHED_GOOD',
          item_id: item.item_id,
          item_name: invLine.product_name,
          roll_id: null,
          location_id: item.location_id || '',
          quantity: String(qty),
          unit_price: String(price),
          line_total: String(lineTotal),
          qc_passed: item.qc_passed !== undefined ? Boolean(item.qc_passed) : true,
        });
      }
    } else {
      sourceType = 'GRN';
      const grn = await Grn.findOne({
        tenant_id: tenantId,
        branch_id: branchId,
        grn_id: sourceId,
        status: { $ne: 'CANCELLED' },
      })
        .session(session)
        .lean();
      if (!grn) throw new ApiError(404, 'Active GRN not found in this branch.');

      const po = await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: grn.po_id }).session(session).lean();
      supplierId = po ? po.supplier_id : null;

      for (const item of payload.items_embedded) {
        const grnLine = grn.received_items_embedded.find((i) => i.material_id === item.item_id);
        if (!grnLine) throw new ApiError(400, `Material '${item.item_id}' is not on GRN '${grn.grn_number}'.`);

        const eligible = round3(toNumber(grnLine.received_qty) - (priorQtyMap.get(item.item_id) || 0));
        const qty = round3(item.quantity);
        if (qty <= 0 || qty > eligible + 0.001) {
          throw new ApiError(409, `Return quantity (${qty}) exceeds eligible received quantity (${eligible}) for '${item.item_id}'.`);
        }

        const price = item.unit_price !== undefined ? round2(item.unit_price) : toNumber(grnLine.unit_price);
        const lineTotal = round2(qty * price);
        totalAmount = round2(totalAmount + lineTotal);

        builtItems.push({
          item_type: 'RAW_MATERIAL',
          item_id: item.item_id,
          item_name: grnLine.material_name,
          roll_id: item.roll_id || null,
          location_id: item.location_id || grnLine.location_id || '',
          quantity: String(qty),
          unit_price: String(price),
          line_total: String(lineTotal),
          qc_passed: false,
        });
      }
    }

    const returnNumber = await generateDocumentNumber(ReturnDoc, {
      tenantId,
      field: 'return_number',
      prefix: returnType === 'SALES_RETURN' ? 'SRN' : 'PRN',
      session,
    });

    const [ret] = await ReturnDoc.create(
      [
        {
          return_id: generateId('RET'),
          tenant_id: tenantId,
          branch_id: branchId,
          return_number: returnNumber,
          return_type: returnType,
          customer_id: customerId,
          supplier_id: supplierId,
          source_type: sourceType,
          source_id: sourceId,
          return_date: payload.return_date ? new Date(payload.return_date) : new Date(),
          items_embedded: builtItems,
          total_amount: String(totalAmount),
          reason: payload.reason.trim(),
          status: 'DRAFT',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'RETURN', recordId: ret.return_id, session });
    return ret.toJSON();
  });
};

export const approveReturnService = async (tenantId, returnId, payload = {}, actorUserId) => {
  return withTransaction(async (session) => {
    const ret = await ReturnDoc.findOne({ tenant_id: tenantId, return_id: returnId }).session(session);
    if (!ret) throw new ApiError(404, 'Return document not found.');
    if (ret.status !== 'DRAFT') throw new ApiError(409, `Cannot approve return in '${ret.status}' status.`);

    const ledgerEntries = [];

    for (const item of ret.items_embedded) {
      const targetLoc = item.location_id || payload.location_id;
      if (ret.return_type === 'SALES_RETURN') {
        if (item.qc_passed && targetLoc) {
          ledgerEntries.push(
            await postStockLedgerEntry({
              tenantId,
              branchId: ret.branch_id,
              locationId: targetLoc,
              itemType: 'FINISHED_GOOD',
              itemId: item.item_id,
              transactionType: 'SALES_RETURN',
              sourceType: 'RETURN',
              sourceId: ret.return_id,
              quantityIn: toNumber(item.quantity),
              createdBy: actorUserId,
              session,
            })
          );
        }
      } else if (targetLoc) {
        ledgerEntries.push(
          await postStockLedgerEntry({
            tenantId,
            branchId: ret.branch_id,
            locationId: targetLoc,
            itemType: 'RAW_MATERIAL',
            itemId: item.item_id,
            rollId: item.roll_id || null,
            transactionType: 'PURCHASE_RETURN',
            sourceType: 'RETURN',
            sourceId: ret.return_id,
            quantityOut: toNumber(item.quantity),
            createdBy: actorUserId,
            session,
          })
        );
      }
    }

    ret.status = 'COMPLETED';
    await ret.save(sessionOpt(session));
    await logAudit({ tenantId, userId: actorUserId, action: 'APPROVE', module: 'RETURN', recordId: returnId, session });
    return { return_doc: ret.toJSON(), stock_ledger_entries: ledgerEntries };
  });
};

export const listReturnsService = async (tenantId, query = {}) => {
  const { page, limit, skip, sort } = parsePagination(query, '-return_date');
  const filter = { tenant_id: tenantId };
  if (query.branch_id) filter.branch_id = String(query.branch_id).trim();
  if (query.return_type) filter.return_type = String(query.return_type).toUpperCase();
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.source_id) filter.source_id = String(query.source_id).trim();

  const [items, total] = await Promise.all([
    ReturnDoc.find(filter).sort(sort).skip(skip).limit(limit),
    ReturnDoc.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};
