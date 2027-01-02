/**
 * @file Returns service (Sales Returns & Purchase Returns)
 * Prevents over-returning against original SALES_INVOICE/GRN and posts stock movements on approval.
 */
import { ReturnDoc } from '../models/Return.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { SalesOrder } from '../models/SalesOrder.model.js';
import { Grn } from '../models/Grn.model.js';
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { StockLedger } from '../models/StockLedger.model.js';
import { Roll } from '../models/Roll.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { generateDocumentNumber } from '../utils/docNumber.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round2, round3, toNumber } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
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

export const approveReturnService = async (tenantId, returnId, payload = {}, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const ret = await ReturnDoc.findOne({ tenant_id: tenantId, return_id: returnId }).session(session);
    if (!ret) throw new ApiError(404, 'Return document not found.');
    if (authContext) assertBranchAccess(authContext, ret.branch_id, 'return');
    if (ret.status !== 'DRAFT') throw new ApiError(409, `Cannot approve return in '${ret.status}' status.`);

    // Prevent duplicate stock posting for the same return
    const existingLedger = await StockLedger.findOne({
      tenant_id: tenantId,
      source_type: 'RETURN',
      source_id: ret.return_id,
    }).session(session).lean();
    if (existingLedger) {
      throw new ApiError(409, 'Stock movements have already been posted for this return.');
    }

    const ledgerEntries = [];

    for (const item of ret.items_embedded) {
      const targetLoc = item.location_id || payload.location_id;
      const qty = toNumber(item.quantity);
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
              quantityIn: qty,
              createdBy: actorUserId,
              session,
            })
          );
        }
      } else {
        // Update roll balance & status for roll-based purchase returns
        if (item.roll_id) {
          const roll = await Roll.findOne({
            tenant_id: tenantId,
            branch_id: ret.branch_id,
            roll_id: item.roll_id,
          }).session(session);
          if (!roll) throw new ApiError(404, `Roll '${item.roll_id}' not found in this branch.`);
          const remaining = toNumber(roll.remaining_weight);
          if (qty > remaining) {
            throw new ApiError(409, `Return quantity (${qty}) exceeds remaining roll weight (${remaining}).`);
          }
          const newRemaining = round3(remaining - qty);
          roll.remaining_weight = String(newRemaining);
          if (newRemaining <= 0) roll.status = 'RETURNED';
          await roll.save(sessionOpt(session));
        }

        if (targetLoc) {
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
              quantityOut: qty,
              createdBy: actorUserId,
              session,
            })
          );
        }
      }
    }

    ret.status = 'COMPLETED';
    await ret.save(sessionOpt(session));

    // Sync linked Sales Order status to PARTIALLY_RETURNED or RETURNED when goods come back
    if (ret.return_type === 'SALES_RETURN') {
      const srcInv = await SalesInvoice.findOne({ tenant_id: tenantId, invoice_id: ret.source_id })
        .session(session)
        .lean();
      if (srcInv?.sales_order_id) {
        const so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: srcInv.sales_order_id }).session(session);
        if (so && so.status !== 'CANCELLED') {
          const linkedInvs = await SalesInvoice.find({
            tenant_id: tenantId,
            sales_order_id: so.sales_order_id,
            status: { $ne: 'CANCELLED' },
          })
            .session(session)
            .lean();
          const invIds = linkedInvs.map((i) => i.invoice_id);
          const allSoReturns = await ReturnDoc.find({
            tenant_id: tenantId,
            return_type: 'SALES_RETURN',
            source_id: { $in: invIds },
            status: { $in: ['APPROVED', 'COMPLETED'] },
          })
            .session(session)
            .lean();

          const totalOrdered = (so.items_embedded || []).reduce((s, li) => s + toNumber(li.ordered_qty), 0);
          const totalReturned = allSoReturns.reduce(
            (s, r) => s + (r.items_embedded || []).reduce((ls, li) => ls + toNumber(li.quantity), 0),
            0
          );

          if (totalOrdered > 0 && totalReturned > 0) {
            so.status = totalReturned >= totalOrdered - 0.001 ? 'RETURNED' : 'PARTIALLY_RETURNED';
            await so.save(sessionOpt(session));
          }
        }
      }
    }

    await logAudit({ tenantId, userId: actorUserId, action: 'APPROVE', module: 'RETURN', recordId: returnId, session });
    return { return_doc: ret.toJSON(), stock_ledger_entries: ledgerEntries };
  });
};

export const listReturnsService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-return_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.return_type) filter.return_type = String(query.return_type).toUpperCase();
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.source_id) filter.source_id = String(query.source_id).trim();

  const [items, total] = await Promise.all([
    ReturnDoc.find(filter).sort(sort).skip(skip).limit(limit),
    ReturnDoc.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};
