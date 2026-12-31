/**
 * @file Financial adjustment service (customer/supplier credit & debit notes)
 * Enforces mutually exclusive party linkage (customer_id OR supplier_id) and GST totals.
 */
import { FinancialAdjustment } from '../models/FinancialAdjustment.model.js';
import { Customer } from '../models/Customer.model.js';
import { Supplier } from '../models/Supplier.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { generateDocumentNumber } from '../utils/docNumber.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round2 } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
import { logAudit } from './auditLog.service.js';

export const createFinancialAdjustmentService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const adjType = payload.adjustment_type.trim().toUpperCase();
    const isCustomerAdj = adjType.startsWith('CUSTOMER_');
    const isSupplierAdj = adjType.startsWith('SUPPLIER_');
    let customerId = null;
    let supplierId = null;

    if (isCustomerAdj) {
      if (!payload.customer_id || payload.supplier_id) {
        throw new ApiError(400, `${adjType} must populate customer_id only.`);
      }
      const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: payload.customer_id }).session(session).lean();
      if (!customer) throw new ApiError(404, 'Customer not found.');
      customerId = customer.customer_id;
    } else if (isSupplierAdj) {
      if (!payload.supplier_id || payload.customer_id) {
        throw new ApiError(400, `${adjType} must populate supplier_id only.`);
      }
      const supplier = await Supplier.findOne({ tenant_id: tenantId, supplier_id: payload.supplier_id }).session(session).lean();
      if (!supplier) throw new ApiError(404, 'Supplier not found.');
      supplierId = supplier.supplier_id;
    }

    const referenceType = (payload.reference_type || 'GENERAL').toUpperCase();
    const referenceId = String(payload.reference_id || '').trim() || (!isCustomerAdj && !isSupplierAdj ? 'MISC' : '');
    if ((isCustomerAdj || isSupplierAdj) && !referenceId) {
      throw new ApiError(400, `Reference ID is required for ${adjType}.`);
    }

    const taxable = round2(payload.taxable_amount);
    const cgst = round2(payload.CGST ?? 0);
    const sgst = round2(payload.SGST ?? 0);
    const igst = round2(payload.IGST ?? 0);
    const totalAmount = round2(taxable + cgst + sgst + igst);

    const adjNumber = await generateDocumentNumber(FinancialAdjustment, {
      tenantId,
      field: 'adjustment_number',
      prefix: 'ADJ',
      session,
    });

    const [doc] = await FinancialAdjustment.create(
      [
        {
          adjustment_id: generateId('FAD'),
          tenant_id: tenantId,
          branch_id: branchId,
          customer_id: customerId,
          supplier_id: supplierId,
          adjustment_number: adjNumber,
          adjustment_type: adjType,
          reference_type: referenceType,
          reference_id: referenceId,
          adjustment_date: payload.adjustment_date ? new Date(payload.adjustment_date) : new Date(),
          amount: String(totalAmount),
          taxable_amount: String(taxable),
          CGST: String(cgst),
          SGST: String(sgst),
          IGST: String(igst),
          reason: payload.reason.trim(),
          status: 'POSTED',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'FINANCIAL_ADJUSTMENT', recordId: doc.adjustment_id, session });
    return doc.toJSON();
  });
};

export const postFinancialAdjustmentService = async (tenantId, adjustmentId, actorUserId, authContext = null) => {
  const doc = await FinancialAdjustment.findOne({ tenant_id: tenantId, adjustment_id: adjustmentId });
  if (!doc) throw new ApiError(404, 'Financial adjustment not found.');
  if (authContext) assertBranchAccess(authContext, doc.branch_id, 'financial adjustment');
  if (doc.status !== 'DRAFT') throw new ApiError(409, `Cannot post adjustment in '${doc.status}' status.`);
  doc.status = 'POSTED';
  await doc.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'POST', module: 'FINANCIAL_ADJUSTMENT', recordId: adjustmentId });
  return doc.toJSON();
};

export const cancelFinancialAdjustmentService = async (tenantId, adjustmentId, actorUserId, authContext = null) => {
  const doc = await FinancialAdjustment.findOne({ tenant_id: tenantId, adjustment_id: adjustmentId });
  if (!doc) throw new ApiError(404, 'Financial adjustment not found.');
  if (authContext) assertBranchAccess(authContext, doc.branch_id, 'financial adjustment');
  if (doc.status === 'CANCELLED') throw new ApiError(409, 'Adjustment is already cancelled.');
  doc.status = 'CANCELLED';
  await doc.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'CANCEL', module: 'FINANCIAL_ADJUSTMENT', recordId: adjustmentId });
  return doc.toJSON();
};

export const listFinancialAdjustmentsService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-adjustment_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.adjustment_type) filter.adjustment_type = String(query.adjustment_type).toUpperCase();
  if (query.customer_id) filter.customer_id = String(query.customer_id).trim();
  if (query.supplier_id) filter.supplier_id = String(query.supplier_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [items, total] = await Promise.all([
    FinancialAdjustment.find(filter).sort(sort).skip(skip).limit(limit),
    FinancialAdjustment.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};
