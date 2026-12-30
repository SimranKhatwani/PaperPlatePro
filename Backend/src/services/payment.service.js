/**
 * @file Payment service (customer receipts & supplier payments)
 * Validates party ownership, embedded document allocations, and outstanding balances atomically.
 */
import { Payment } from '../models/Payment.model.js';
import { Customer } from '../models/Customer.model.js';
import { Supplier } from '../models/Supplier.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { Grn } from '../models/Grn.model.js';
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { ReturnDoc } from '../models/Return.model.js';
import { FinancialAdjustment } from '../models/FinancialAdjustment.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round2, toNumber } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
import { getInvoiceOutstanding } from './sales.service.js';
import { logAudit } from './auditLog.service.js';

const getGrnOutstanding = async (tenantId, grnId, session) => {
  const grn = await Grn.findOne({ tenant_id: tenantId, grn_id: grnId }).session(session).lean();
  if (!grn) throw new ApiError(404, `GRN '${grnId}' not found.`);

  const agg = Payment.aggregate([
    { $match: { tenant_id: tenantId, status: 'POSTED', 'allocations_embedded.document_id': grnId } },
    { $unwind: '$allocations_embedded' },
    { $match: { 'allocations_embedded.document_id': grnId, 'allocations_embedded.document_type': 'GRN' } },
    { $group: { _id: null, total: { $sum: '$allocations_embedded.allocated_amount' } } },
  ]);
  if (session) agg.session(session);
  const paidRes = await agg;
  const paid = paidRes.length ? toNumber(paidRes[0].total) : 0;

  const returns = await ReturnDoc.find({
    tenant_id: tenantId,
    return_type: 'PURCHASE_RETURN',
    source_type: 'GRN',
    source_id: grnId,
    status: { $in: ['APPROVED', 'COMPLETED'] },
  })
    .session(session)
    .lean();
  const returned = returns.reduce((s, r) => s + toNumber(r.total_amount), 0);

  // Include all non-cancelled GRN-linked supplier financial adjustments (matches computeSupplierBalance)
  const adjustments = await FinancialAdjustment.find({
    tenant_id: tenantId,
    reference_type: 'GRN',
    reference_id: grnId,
    adjustment_type: { $in: ['SUPPLIER_DEBIT', 'SUPPLIER_CREDIT'] },
    status: { $ne: 'CANCELLED' },
  })
    .session(session)
    .lean();
  const debitAdj = adjustments
    .filter((a) => a.adjustment_type === 'SUPPLIER_DEBIT')
    .reduce((s, a) => s + toNumber(a.amount), 0);
  const creditAdj = adjustments
    .filter((a) => a.adjustment_type === 'SUPPLIER_CREDIT')
    .reduce((s, a) => s + toNumber(a.amount), 0);

  return round2(Math.max(0, toNumber(grn.bill_amount) + creditAdj - paid - returned - debitAdj));
};

export const createPaymentService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const paymentType = payload.payment_type.toUpperCase();
    const amount = round2(payload.amount);
    if (amount <= 0) throw new ApiError(400, 'Payment amount must be greater than zero.');

    let customerId = null;
    let supplierId = null;

    if (paymentType === 'CUSTOMER_RECEIPT') {
      if (!payload.customer_id || payload.supplier_id) {
        throw new ApiError(400, 'CUSTOMER_RECEIPT requires customer_id only.');
      }
      const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: payload.customer_id }).session(session).lean();
      if (!customer) throw new ApiError(404, 'Customer not found.');
      customerId = customer.customer_id;
    } else {
      if (!payload.supplier_id || payload.customer_id) {
        throw new ApiError(400, 'SUPPLIER_PAYMENT requires supplier_id only.');
      }
      const supplier = await Supplier.findOne({ tenant_id: tenantId, supplier_id: payload.supplier_id }).session(session).lean();
      if (!supplier) throw new ApiError(404, 'Supplier not found.');
      supplierId = supplier.supplier_id;
    }

    const allocations = [];
    let totalAllocated = 0;

    for (const alloc of payload.allocations_embedded || []) {
      const allocAmt = round2(alloc.allocated_amount);
      if (allocAmt <= 0) throw new ApiError(400, 'allocated_amount must be greater than zero.');
      totalAllocated = round2(totalAllocated + allocAmt);

      if (paymentType === 'CUSTOMER_RECEIPT') {
        if (alloc.document_type !== 'SALES_INVOICE') {
          throw new ApiError(400, 'Customer receipts can only be allocated to SALES_INVOICE documents.');
        }
        const invoice = await SalesInvoice.findOne({
          tenant_id: tenantId,
          customer_id: customerId,
          invoice_id: alloc.document_id,
          status: 'POSTED',
        })
          .session(session)
          .lean();
        if (!invoice) {
          throw new ApiError(404, `Posted sales invoice '${alloc.document_id}' not found for this customer.`);
        }
        const bal = await getInvoiceOutstanding(tenantId, invoice.invoice_id, session);
        if (allocAmt > bal.outstanding_amount + 0.01) {
          throw new ApiError(
            409,
            `Allocation (${allocAmt}) exceeds outstanding balance (${bal.outstanding_amount}) on invoice '${invoice.invoice_number}'.`
          );
        }
      } else {
        if (alloc.document_type !== 'GRN') {
          throw new ApiError(400, 'Supplier payments can only be allocated to GRN documents.');
        }
        const grn = await Grn.findOne({ tenant_id: tenantId, grn_id: alloc.document_id, status: { $ne: 'CANCELLED' } })
          .session(session)
          .lean();
        if (!grn) throw new ApiError(404, `Active GRN '${alloc.document_id}' not found.`);

        const po = await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: grn.po_id, supplier_id: supplierId })
          .session(session)
          .lean();
        if (!po) {
          throw new ApiError(403, `GRN '${grn.grn_number}' does not belong to supplier '${supplierId}'.`);
        }

        const outstanding = await getGrnOutstanding(tenantId, grn.grn_id, session);
        if (allocAmt > outstanding + 0.01) {
          throw new ApiError(
            409,
            `Allocation (${allocAmt}) exceeds outstanding bill balance (${outstanding}) on GRN '${grn.grn_number}'.`
          );
        }
      }

      allocations.push({
        document_type: alloc.document_type,
        document_id: alloc.document_id,
        allocated_amount: String(allocAmt),
      });
    }

    if (totalAllocated > amount + 0.01) {
      throw new ApiError(400, `Total allocated amount (${totalAllocated}) cannot exceed payment amount (${amount}).`);
    }

    const [payment] = await Payment.create(
      [
        {
          payment_id: generateId('PAY'),
          tenant_id: tenantId,
          branch_id: branchId,
          customer_id: customerId,
          supplier_id: supplierId,
          payment_type: paymentType,
          allocations_embedded: allocations,
          amount: String(amount),
          payment_mode: payload.payment_mode.toUpperCase(),
          payment_date: payload.payment_date ? new Date(payload.payment_date) : new Date(),
          status: 'POSTED',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'PAYMENT', recordId: payment.payment_id, session });

    // Keep any legacy DRAFT adjustments linked to this supplier/GRN in sync as POSTED
    if (paymentType === 'SUPPLIER_PAYMENT' && supplierId) {
      await FinancialAdjustment.updateMany(
        { tenant_id: tenantId, supplier_id: supplierId, status: 'DRAFT' },
        { $set: { status: 'POSTED' } },
        sessionOpt(session)
      );
    }

    return payment.toJSON();
  });
};

export const cancelPaymentService = async (tenantId, paymentId, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const payment = await Payment.findOne({ tenant_id: tenantId, payment_id: paymentId }).session(session);
    if (!payment) throw new ApiError(404, 'Payment not found.');
    if (authContext) assertBranchAccess(authContext, payment.branch_id, 'payment');
    if (payment.status === 'CANCELLED') throw new ApiError(409, 'Payment is already cancelled.');
    payment.status = 'CANCELLED';
    await payment.save(sessionOpt(session));
    await logAudit({ tenantId, userId: actorUserId, action: 'CANCEL', module: 'PAYMENT', recordId: paymentId, session });
    return payment.toJSON();
  });
};

export const listPaymentsService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-payment_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.payment_type) filter.payment_type = String(query.payment_type).toUpperCase();
  if (query.customer_id) filter.customer_id = String(query.customer_id).trim();
  if (query.supplier_id) filter.supplier_id = String(query.supplier_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [items, total] = await Promise.all([
    Payment.find(filter).sort(sort).skip(skip).limit(limit),
    Payment.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};
