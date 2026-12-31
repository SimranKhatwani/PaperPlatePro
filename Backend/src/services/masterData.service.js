/**
 * @file Master data service (Customers, Suppliers, Raw Materials, Finished Goods & BOM)
 * Calculates party outstanding balances and item stock dynamically from transaction collections.
 */
import { Customer } from '../models/Customer.model.js';
import { Supplier } from '../models/Supplier.model.js';
import { RawMaterial } from '../models/RawMaterial.model.js';
import { FinishedGood } from '../models/FinishedGood.model.js';
import { SalesOrder } from '../models/SalesOrder.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { Grn } from '../models/Grn.model.js';
import { ReturnDoc } from '../models/Return.model.js';
import { Payment } from '../models/Payment.model.js';
import { FinancialAdjustment } from '../models/FinancialAdjustment.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { buildPaginatedResult, escapeRegex, parsePagination, round2, toNumber } from '../utils/pagination.js';
import { getBulkStockBalances, getStockBalance } from './inventory.service.js';
import { logAudit } from './auditLog.service.js';

// ---------------- Outstanding Balance Helpers ----------------
export const calculateCustomerOutstanding = async (tenantId, customerId) => {
  const [invoices, receipts, returns, adjustments] = await Promise.all([
    SalesInvoice.find({ tenant_id: tenantId, customer_id: customerId, status: 'POSTED' }).lean(),
    Payment.find({ tenant_id: tenantId, customer_id: customerId, payment_type: 'CUSTOMER_RECEIPT', status: 'POSTED' }).lean(),
    ReturnDoc.find({ tenant_id: tenantId, customer_id: customerId, return_type: 'SALES_RETURN', status: { $in: ['APPROVED', 'COMPLETED'] } }).lean(),
    FinancialAdjustment.find({ tenant_id: tenantId, customer_id: customerId, status: 'POSTED' }).lean(),
  ]);

  const totalInvoiced = invoices.reduce((s, d) => s + toNumber(d.grand_total), 0);
  const totalReceived = receipts.reduce((s, d) => s + toNumber(d.amount), 0);
  const totalReturns = returns.reduce((s, d) => s + toNumber(d.total_amount), 0);
  const totalDebitAdj = adjustments
    .filter((a) => a.adjustment_type === 'CUSTOMER_DEBIT')
    .reduce((s, a) => s + toNumber(a.amount), 0);
  const totalCreditAdj = adjustments
    .filter((a) => a.adjustment_type === 'CUSTOMER_CREDIT')
    .reduce((s, a) => s + toNumber(a.amount), 0);

  return {
    total_invoiced: round2(totalInvoiced),
    total_received: round2(totalReceived),
    total_sales_returns: round2(totalReturns),
    total_debit_adjustments: round2(totalDebitAdj),
    total_credit_adjustments: round2(totalCreditAdj),
    outstanding_balance: round2(totalInvoiced + totalDebitAdj - totalReceived - totalReturns - totalCreditAdj),
  };
};

export const calculateSupplierOutstanding = async (tenantId, supplierId) => {
  const pos = await PurchaseOrder.find({ tenant_id: tenantId, supplier_id: supplierId }).select('po_id -_id').lean();
  const poIds = pos.map((p) => p.po_id);

  const [grns, payments, returns, adjustments] = await Promise.all([
    poIds.length
      ? Grn.find({ tenant_id: tenantId, po_id: { $in: poIds }, status: { $ne: 'CANCELLED' } }).lean()
      : [],
    Payment.find({ tenant_id: tenantId, supplier_id: supplierId, payment_type: 'SUPPLIER_PAYMENT', status: 'POSTED' }).lean(),
    ReturnDoc.find({ tenant_id: tenantId, supplier_id: supplierId, return_type: 'PURCHASE_RETURN', status: { $in: ['APPROVED', 'COMPLETED'] } }).lean(),
    FinancialAdjustment.find({ tenant_id: tenantId, supplier_id: supplierId, status: { $ne: 'CANCELLED' } }).lean(),
  ]);

  const totalBilled = grns.reduce((s, d) => s + toNumber(d.bill_amount), 0);
  const totalPaid = payments.reduce((s, d) => s + toNumber(d.amount), 0);
  const totalReturns = returns.reduce((s, d) => s + toNumber(d.total_amount), 0);
  const totalDebitAdj = adjustments
    .filter((a) => a.adjustment_type === 'SUPPLIER_DEBIT')
    .reduce((s, a) => s + toNumber(a.amount), 0);
  const totalCreditAdj = adjustments
    .filter((a) => a.adjustment_type === 'SUPPLIER_CREDIT')
    .reduce((s, a) => s + toNumber(a.amount), 0);

  return {
    total_billed: round2(totalBilled),
    total_paid: round2(totalPaid),
    total_purchase_returns: round2(totalReturns),
    total_debit_adjustments: round2(totalDebitAdj),
    total_credit_adjustments: round2(totalCreditAdj),
    adjustments: adjustments.map((a) => ({
      adjustment_id: a.adjustment_id,
      adjustment_number: a.adjustment_number,
      adjustment_type: a.adjustment_type,
      amount: round2(toNumber(a.amount)),
      reason: a.reason || '',
    })),
    outstanding_balance: round2(totalBilled + totalCreditAdj - totalPaid - totalReturns - totalDebitAdj),
  };
};

// ---------------- Customers ----------------
const generateNextCustomerCode = async (tenantId) => {
  const existing = await Customer.find({ tenant_id: tenantId })
    .select('customer_code -_id')
    .lean();
  let maxNum = 0;
  for (const row of existing) {
    const match = String(row.customer_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `CUST-${String(maxNum + 1).padStart(3, '0')}`;
};

export const createCustomerService = async (tenantId, payload, actorUserId) => {
  const code = payload.customer_code?.trim()
    ? payload.customer_code.trim().toUpperCase()
    : await generateNextCustomerCode(tenantId);

  const customer = await Customer.create({
    customer_id: generateId('CUS'),
    customer_code: code,
    tenant_id: tenantId,
    customer_name: payload.customer_name.trim(),
    contact_person: payload.contact_person ? payload.contact_person.trim() : '',
    customer_type: payload.customer_type || 'WHOLESALER',
    GSTIN: payload.GSTIN ? payload.GSTIN.trim().toUpperCase() : '',
    PAN: payload.PAN ? payload.PAN.trim().toUpperCase() : '',
    phone: payload.phone.trim(),
    email: payload.email ? payload.email.trim().toLowerCase() : '',
    city: payload.city ? payload.city.trim() : '',
    state: payload.state ? payload.state.trim() : '',
    address: payload.address ? payload.address.trim() : '',
    credit_limit: payload.credit_limit !== undefined ? Number(payload.credit_limit) : 0,
    payment_terms: payload.payment_terms ? payload.payment_terms.trim() : '',
    status: payload.status || 'ACTIVE',
  });
  await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'CUSTOMER', recordId: customer.customer_id });
  return customer.toJSON();
};

export const listCustomersService = async (tenantId, query = {}) => {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenant_id: tenantId };
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.customer_type) filter.customer_type = String(query.customer_type).toUpperCase();
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [
      { customer_code: rx },
      { customer_name: rx },
      { contact_person: rx },
      { phone: rx },
      { email: rx },
      { city: rx },
      { state: rx },
      { GSTIN: rx },
    ];
  }

  const [items, total] = await Promise.all([
    Customer.find(filter).sort(sort).skip(skip).limit(limit),
    Customer.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

export const getCustomerByIdService = async (tenantId, customerId) => {
  const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: customerId });
  if (!customer) throw new ApiError(404, 'Customer not found.');
  const balance = await calculateCustomerOutstanding(tenantId, customerId);
  return { customer: customer.toJSON(), balance };
};

export const getCustomerLedgerHistoryService = async (tenantId, customerId) => {
  const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: customerId });
  if (!customer) throw new ApiError(404, 'Customer not found.');

  const [orders, invoices, returns, payments, balance] = await Promise.all([
    SalesOrder.find({ tenant_id: tenantId, customer_id: customerId }).sort({ order_date: -1 }),
    SalesInvoice.find({ tenant_id: tenantId, customer_id: customerId }).sort({ invoice_date: -1 }),
    ReturnDoc.find({ tenant_id: tenantId, customer_id: customerId, return_type: 'SALES_RETURN' }).sort({ return_date: -1 }),
    Payment.find({ tenant_id: tenantId, customer_id: customerId, payment_type: 'CUSTOMER_RECEIPT' }).sort({ payment_date: -1 }),
    calculateCustomerOutstanding(tenantId, customerId),
  ]);

  return {
    customer: customer.toJSON(),
    balance,
    sales_orders: orders.map((d) => d.toJSON()),
    sales_invoices: invoices.map((d) => d.toJSON()),
    returns: returns.map((d) => d.toJSON()),
    payments: payments.map((d) => d.toJSON()),
  };
};

export const updateCustomerService = async (tenantId, customerId, payload, actorUserId) => {
  const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: customerId });
  if (!customer) throw new ApiError(404, 'Customer not found.');

  const fields = [
    'customer_code', 'customer_name', 'contact_person', 'customer_type',
    'GSTIN', 'PAN', 'phone', 'email', 'city', 'state', 'address',
    'credit_limit', 'payment_terms', 'status',
  ];
  for (const field of fields) {
    if (payload[field] !== undefined) customer[field] = payload[field];
  }
  await customer.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'UPDATE', module: 'CUSTOMER', recordId: customerId });
  return customer.toJSON();
};

export const updateCustomerStatusService = async (tenantId, customerId, status, actorUserId) => {
  const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: customerId });
  if (!customer) throw new ApiError(404, 'Customer not found.');
  customer.status = status;
  await customer.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'STATUS_UPDATE', module: 'CUSTOMER', recordId: customerId });
  return customer.toJSON();
};

export const deleteCustomerService = async (tenantId, customerId, actorUserId) => {
  const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: customerId });
  if (!customer) throw new ApiError(404, 'Customer not found.');
  const linkedOrders = await SalesOrder.countDocuments({ tenant_id: tenantId, customer_id: customerId });
  if (linkedOrders > 0) {
    throw new ApiError(409, 'Cannot delete customer with existing sales orders. Set status to INACTIVE instead.');
  }
  await Customer.deleteOne({ tenant_id: tenantId, customer_id: customerId });
  await logAudit({ tenantId, userId: actorUserId, action: 'DELETE', module: 'CUSTOMER', recordId: customerId });
  return { customer_id: customerId, deleted: true };
};

// ---------------- Suppliers ----------------
const generateNextSupplierCode = async (tenantId) => {
  const existing = await Supplier.find({ tenant_id: tenantId })
    .select('supplier_code -_id')
    .lean();
  let maxNum = 0;
  for (const row of existing) {
    const match = String(row.supplier_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `SUP-${String(maxNum + 1).padStart(3, '0')}`;
};

export const createSupplierService = async (tenantId, payload, actorUserId) => {
  const code = payload.supplier_code?.trim()
    ? payload.supplier_code.trim().toUpperCase()
    : await generateNextSupplierCode(tenantId);

  const supplier = await Supplier.create({
    supplier_id: generateId('SUP'),
    supplier_code: code,
    tenant_id: tenantId,
    supplier_name: payload.supplier_name.trim(),
    contact_person: payload.contact_person ? payload.contact_person.trim() : '',
    supplier_type: payload.supplier_type || 'DISTRIBUTOR',
    GSTIN: payload.GSTIN ? payload.GSTIN.trim().toUpperCase() : '',
    PAN: payload.PAN ? payload.PAN.trim().toUpperCase() : '',
    phone: payload.phone.trim(),
    email: payload.email ? payload.email.trim().toLowerCase() : '',
    city: payload.city ? payload.city.trim() : '',
    state: payload.state ? payload.state.trim() : '',
    address: payload.address ? payload.address.trim() : '',
    payment_terms: payload.payment_terms ? payload.payment_terms.trim() : '',
    status: payload.status || 'ACTIVE',
  });
  await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'SUPPLIER', recordId: supplier.supplier_id });
  return supplier.toJSON();
};

export const listSuppliersService = async (tenantId, query = {}) => {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenant_id: tenantId };
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.supplier_type) filter.supplier_type = String(query.supplier_type).toUpperCase();
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [
      { supplier_code: rx },
      { supplier_name: rx },
      { contact_person: rx },
      { phone: rx },
      { email: rx },
      { city: rx },
      { state: rx },
      { GSTIN: rx },
    ];
  }

  const [items, total] = await Promise.all([
    Supplier.find(filter).sort(sort).skip(skip).limit(limit),
    Supplier.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

export const getSupplierByIdService = async (tenantId, supplierId) => {
  const supplier = await Supplier.findOne({ tenant_id: tenantId, supplier_id: supplierId });
  if (!supplier) throw new ApiError(404, 'Supplier not found.');
  const balance = await calculateSupplierOutstanding(tenantId, supplierId);
  return { supplier: supplier.toJSON(), balance };
};

export const getSupplierLedgerHistoryService = async (tenantId, supplierId) => {
  const supplier = await Supplier.findOne({ tenant_id: tenantId, supplier_id: supplierId });
  if (!supplier) throw new ApiError(404, 'Supplier not found.');

  const purchaseOrders = await PurchaseOrder.find({ tenant_id: tenantId, supplier_id: supplierId }).sort({ po_date: -1 });
  const poIds = purchaseOrders.map((p) => p.po_id);

  const [grns, returns, payments, balance] = await Promise.all([
    poIds.length ? Grn.find({ tenant_id: tenantId, po_id: { $in: poIds } }).sort({ received_date: -1 }) : [],
    ReturnDoc.find({ tenant_id: tenantId, supplier_id: supplierId, return_type: 'PURCHASE_RETURN' }).sort({ return_date: -1 }),
    Payment.find({ tenant_id: tenantId, supplier_id: supplierId, payment_type: 'SUPPLIER_PAYMENT' }).sort({ payment_date: -1 }),
    calculateSupplierOutstanding(tenantId, supplierId),
  ]);

  return {
    supplier: supplier.toJSON(),
    balance,
    purchase_orders: purchaseOrders.map((d) => d.toJSON()),
    grns: grns.map((d) => d.toJSON()),
    returns: returns.map((d) => d.toJSON()),
    payments: payments.map((d) => d.toJSON()),
  };
};

export const updateSupplierService = async (tenantId, supplierId, payload, actorUserId) => {
  const supplier = await Supplier.findOne({ tenant_id: tenantId, supplier_id: supplierId });
  if (!supplier) throw new ApiError(404, 'Supplier not found.');

  const fields = [
    'supplier_code', 'supplier_name', 'contact_person', 'supplier_type',
    'GSTIN', 'PAN', 'phone', 'email', 'city', 'state', 'address',
    'payment_terms', 'status',
  ];
  for (const field of fields) {
    if (payload[field] !== undefined) supplier[field] = payload[field];
  }
  await supplier.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'UPDATE', module: 'SUPPLIER', recordId: supplierId });
  return supplier.toJSON();
};

export const updateSupplierStatusService = async (tenantId, supplierId, status, actorUserId) => {
  const supplier = await Supplier.findOne({ tenant_id: tenantId, supplier_id: supplierId });
  if (!supplier) throw new ApiError(404, 'Supplier not found.');
  supplier.status = status;
  await supplier.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'STATUS_UPDATE', module: 'SUPPLIER', recordId: supplierId });
  return supplier.toJSON();
};

export const deleteSupplierService = async (tenantId, supplierId, actorUserId) => {
  const supplier = await Supplier.findOne({ tenant_id: tenantId, supplier_id: supplierId });
  if (!supplier) throw new ApiError(404, 'Supplier not found.');
  const linkedPos = await PurchaseOrder.countDocuments({ tenant_id: tenantId, supplier_id: supplierId });
  if (linkedPos > 0) {
    throw new ApiError(409, 'Cannot delete supplier with existing purchase orders. Set status to INACTIVE instead.');
  }
  await Supplier.deleteOne({ tenant_id: tenantId, supplier_id: supplierId });
  await logAudit({ tenantId, userId: actorUserId, action: 'DELETE', module: 'SUPPLIER', recordId: supplierId });
  return { supplier_id: supplierId, deleted: true };
};

// ---------------- Raw Materials ----------------
const generateNextMaterialCode = async (tenantId) => {
  const existing = await RawMaterial.find({ tenant_id: tenantId })
    .select('item_code -_id')
    .lean();
  let maxNum = 0;
  for (const row of existing) {
    const match = String(row.item_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `RM-${String(maxNum + 1).padStart(3, '0')}`;
};

export const createRawMaterialService = async (tenantId, payload, actorUserId) => {
  const existing = await RawMaterial.findOne({ tenant_id: tenantId, material_name: payload.material_name.trim() }).lean();
  if (existing) throw new ApiError(409, 'A raw material with this name already exists.');

  const code = payload.item_code?.trim()
    ? payload.item_code.trim().toUpperCase()
    : await generateNextMaterialCode(tenantId);

  const material = await RawMaterial.create({
    material_id: generateId('RM'),
    item_code: code,
    tenant_id: tenantId,
    material_name: payload.material_name.trim(),
    description: payload.description ? payload.description.trim() : '',
    category: payload.category.trim(),
    unit: payload.unit.trim().toUpperCase(),
    default_location: payload.default_location ? payload.default_location.trim() : '',
    HSN: payload.HSN ? payload.HSN.trim() : '',
    GST_rate: String(payload.GST_rate ?? 0),
    reorder_level: String(payload.reorder_level ?? 0),
    price_per_unit: payload.price_per_unit !== undefined ? Number(payload.price_per_unit) : 0,
    status: payload.status || 'ACTIVE',
  });
  await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'RAW_MATERIAL', recordId: material.material_id });
  return { ...material.toJSON(), current_stock: 0, is_low_stock: toNumber(material.reorder_level) > 0 };
};

export const listRawMaterialsService = async (tenantId, query = {}) => {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenant_id: tenantId };
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.category) filter.category = new RegExp(escapeRegex(query.category.trim()), 'i');
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [{ item_code: rx }, { material_name: rx }, { description: rx }, { HSN: rx }, { category: rx }];
  }

  const [items, total, stockMap] = await Promise.all([
    RawMaterial.find(filter).sort(sort).skip(skip).limit(limit),
    RawMaterial.countDocuments(filter),
    getBulkStockBalances({ tenantId, branchId: query.branch_id || null, itemType: 'RAW_MATERIAL' }),
  ]);

  let enriched = items.map((doc) => {
    const json = doc.toJSON();
    const currentStock = stockMap.get(json.material_id) || 0;
    return { ...json, current_stock: currentStock, is_low_stock: currentStock <= json.reorder_level };
  });

  if (query.low_stock === 'true') {
    enriched = enriched.filter((m) => m.is_low_stock);
  }

  return buildPaginatedResult(enriched, total, { page, limit });
};

export const getRawMaterialByIdService = async (tenantId, materialId, branchId = null) => {
  const material = await RawMaterial.findOne({ tenant_id: tenantId, material_id: materialId });
  if (!material) throw new ApiError(404, 'Raw material not found.');
  const json = material.toJSON();
  const currentStock = await getStockBalance({ tenantId, branchId, itemType: 'RAW_MATERIAL', itemId: materialId });
  return { ...json, current_stock: currentStock, is_low_stock: currentStock <= json.reorder_level };
};

export const updateRawMaterialService = async (tenantId, materialId, payload, actorUserId) => {
  const material = await RawMaterial.findOne({ tenant_id: tenantId, material_id: materialId });
  if (!material) throw new ApiError(404, 'Raw material not found.');

  if (payload.item_code !== undefined) material.item_code = String(payload.item_code).trim().toUpperCase();
  if (payload.material_name !== undefined) material.material_name = payload.material_name.trim();
  if (payload.description !== undefined) material.description = String(payload.description).trim();
  if (payload.category !== undefined) material.category = payload.category.trim();
  if (payload.unit !== undefined) material.unit = payload.unit.trim().toUpperCase();
  if (payload.default_location !== undefined) material.default_location = String(payload.default_location).trim();
  if (payload.HSN !== undefined) material.HSN = payload.HSN.trim();
  if (payload.GST_rate !== undefined) material.GST_rate = String(payload.GST_rate);
  if (payload.reorder_level !== undefined) material.reorder_level = String(payload.reorder_level);
  if (payload.price_per_unit !== undefined) material.price_per_unit = Number(payload.price_per_unit);
  if (payload.status !== undefined) material.status = String(payload.status).toUpperCase();
  await material.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'UPDATE', module: 'RAW_MATERIAL', recordId: materialId });
  return material.toJSON();
};

export const deleteRawMaterialService = async (tenantId, materialId, actorUserId) => {
  const material = await RawMaterial.findOne({ tenant_id: tenantId, material_id: materialId });
  if (!material) throw new ApiError(404, 'Raw material not found.');
  const stock = await getStockBalance({ tenantId, itemType: 'RAW_MATERIAL', itemId: materialId });
  if (stock > 0) {
    throw new ApiError(409, 'Cannot delete raw material with remaining stock. Set status to INACTIVE instead.');
  }
  await RawMaterial.deleteOne({ tenant_id: tenantId, material_id: materialId });
  await logAudit({ tenantId, userId: actorUserId, action: 'DELETE', module: 'RAW_MATERIAL', recordId: materialId });
  return { material_id: materialId, deleted: true };
};

// ---------------- Finished Goods & Embedded BOM ----------------
const validateAndNormalizeBom = async (tenantId, bomInput = []) => {
  if (!Array.isArray(bomInput) || bomInput.length === 0) return [];
  const seen = new Set();
  const normalized = [];

  for (const entry of bomInput) {
    if (seen.has(entry.material_id)) {
      throw new ApiError(400, `Duplicate raw material '${entry.material_id}' in BOM.`);
    }
    seen.add(entry.material_id);

    const material = await RawMaterial.findOne({ tenant_id: tenantId, material_id: entry.material_id }).lean();
    if (!material) {
      throw new ApiError(404, `BOM raw material '${entry.material_id}' not found.`);
    }

    normalized.push({
      material_id: material.material_id,
      material_name: material.material_name,
      quantity_per_unit: String(entry.quantity_per_unit),
      unit: (entry.unit || material.unit).trim().toUpperCase(),
      wastage_percent: String(entry.wastage_percent ?? 0),
    });
  }
  return normalized;
};

const generateNextFinishedGoodCode = async (tenantId) => {
  const existing = await FinishedGood.find({ tenant_id: tenantId })
    .select('item_code -_id')
    .lean();
  let maxNum = 0;
  for (const row of existing) {
    const match = String(row.item_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `FG-${String(maxNum + 1).padStart(3, '0')}`;
};

export const createFinishedGoodService = async (tenantId, payload, actorUserId) => {
  const existing = await FinishedGood.findOne({ tenant_id: tenantId, product_name: payload.product_name.trim() }).lean();
  if (existing) throw new ApiError(409, 'A finished good with this name already exists.');

  const code = payload.item_code?.trim()
    ? payload.item_code.trim().toUpperCase()
    : await generateNextFinishedGoodCode(tenantId);

  const bom = await validateAndNormalizeBom(tenantId, payload.BOM_embedded || []);
  const sellingUnit = String(payload.selling_unit || payload.unit || 'PCS').trim().toUpperCase();
  const safeSellingUnit = ['PCS', 'PACK', 'BOX', 'BUNDLE'].includes(sellingUnit) ? sellingUnit : 'PCS';
  const piecesPerPack =
    safeSellingUnit === 'PCS' ? 1 : Math.max(1, Math.floor(Number(payload.pieces_per_pack || 1)));
  const product = await FinishedGood.create({
    product_id: generateId('FG'),
    item_code: code,
    tenant_id: tenantId,
    product_name: payload.product_name.trim(),
    description: payload.description ? payload.description.trim() : '',
    category: payload.category.trim(),
    unit: payload.unit.trim().toUpperCase(),
    base_unit: 'PCS',
    selling_unit: safeSellingUnit,
    pieces_per_pack: piecesPerPack,
    size: payload.size ? payload.size.trim() : '',
    HSN: payload.HSN ? payload.HSN.trim() : '',
    GST_rate: String(payload.GST_rate ?? 0),
    price_per_unit: payload.price_per_unit !== undefined ? Number(payload.price_per_unit) : 0,
    status: payload.status || 'ACTIVE',
    BOM_embedded: bom,
  });

  await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'FINISHED_GOOD', recordId: product.product_id });
  return { ...product.toJSON(), current_stock: 0 };
};

export const listFinishedGoodsService = async (tenantId, query = {}) => {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenant_id: tenantId };
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.category) filter.category = new RegExp(escapeRegex(query.category.trim()), 'i');
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [{ item_code: rx }, { product_name: rx }, { description: rx }, { HSN: rx }, { category: rx }, { size: rx }];
  }

  const [items, total, stockMap] = await Promise.all([
    FinishedGood.find(filter).sort(sort).skip(skip).limit(limit),
    FinishedGood.countDocuments(filter),
    getBulkStockBalances({ tenantId, branchId: query.branch_id || null, itemType: 'FINISHED_GOOD' }),
  ]);

  const enriched = items.map((doc) => {
    const json = doc.toJSON();
    return { ...json, current_stock: stockMap.get(json.product_id) || 0 };
  });

  return buildPaginatedResult(enriched, total, { page, limit });
};

export const getFinishedGoodByIdService = async (tenantId, productId, branchId = null) => {
  const product = await FinishedGood.findOne({ tenant_id: tenantId, product_id: productId });
  if (!product) throw new ApiError(404, 'Finished good not found.');
  const currentStock = await getStockBalance({ tenantId, branchId, itemType: 'FINISHED_GOOD', itemId: productId });
  return { ...product.toJSON(), current_stock: currentStock };
};

export const updateFinishedGoodService = async (tenantId, productId, payload, actorUserId) => {
  const product = await FinishedGood.findOne({ tenant_id: tenantId, product_id: productId });
  if (!product) throw new ApiError(404, 'Finished good not found.');

  if (payload.item_code !== undefined) product.item_code = String(payload.item_code).trim().toUpperCase();
  if (payload.product_name !== undefined) product.product_name = payload.product_name.trim();
  if (payload.description !== undefined) product.description = String(payload.description).trim();
  if (payload.category !== undefined) product.category = payload.category.trim();
  if (payload.unit !== undefined) product.unit = payload.unit.trim().toUpperCase();
  if (payload.base_unit !== undefined) product.base_unit = 'PCS';
  if (payload.selling_unit !== undefined) {
    const su = String(payload.selling_unit).trim().toUpperCase();
    if (['PCS', 'PACK', 'BOX', 'BUNDLE'].includes(su)) {
      product.selling_unit = su;
    }
  }
  if (payload.pieces_per_pack !== undefined || payload.selling_unit !== undefined) {
    const activeSu = product.selling_unit || 'PCS';
    product.pieces_per_pack =
      activeSu === 'PCS' ? 1 : Math.max(1, Math.floor(Number(payload.pieces_per_pack ?? product.pieces_per_pack ?? 1)));
  }
  if (payload.size !== undefined) product.size = payload.size.trim();
  if (payload.HSN !== undefined) product.HSN = payload.HSN.trim();
  if (payload.GST_rate !== undefined) product.GST_rate = String(payload.GST_rate);
  if (payload.price_per_unit !== undefined) product.price_per_unit = Number(payload.price_per_unit);
  if (payload.status !== undefined) product.status = String(payload.status).toUpperCase();
  if (payload.BOM_embedded !== undefined) {
    product.BOM_embedded = await validateAndNormalizeBom(tenantId, payload.BOM_embedded);
  }

  await product.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'UPDATE', module: 'FINISHED_GOOD', recordId: productId });
  const currentStock = await getStockBalance({ tenantId, itemType: 'FINISHED_GOOD', itemId: productId });
  return { ...product.toJSON(), current_stock: currentStock };
};

export const deleteFinishedGoodService = async (tenantId, productId, actorUserId) => {
  const product = await FinishedGood.findOne({ tenant_id: tenantId, product_id: productId });
  if (!product) throw new ApiError(404, 'Finished good not found.');
  const stock = await getStockBalance({ tenantId, itemType: 'FINISHED_GOOD', itemId: productId });
  if (stock > 0) {
    throw new ApiError(409, 'Cannot delete finished good with remaining stock. Set status to INACTIVE instead.');
  }
  await FinishedGood.deleteOne({ tenant_id: tenantId, product_id: productId });
  await logAudit({ tenantId, userId: actorUserId, action: 'DELETE', module: 'FINISHED_GOOD', recordId: productId });
  return { product_id: productId, deleted: true };
};

export const upsertBomComponentService = async (tenantId, productId, component, actorUserId) => {
  const product = await FinishedGood.findOne({ tenant_id: tenantId, product_id: productId });
  if (!product) throw new ApiError(404, 'Finished good not found.');

  const material = await RawMaterial.findOne({ tenant_id: tenantId, material_id: component.material_id }).lean();
  if (!material) throw new ApiError(404, `Raw material '${component.material_id}' not found.`);

  const entry = {
    material_id: material.material_id,
    material_name: material.material_name,
    quantity_per_unit: String(component.quantity_per_unit),
    unit: (component.unit || material.unit).trim().toUpperCase(),
    wastage_percent: String(component.wastage_percent ?? 0),
  };

  const idx = product.BOM_embedded.findIndex((b) => b.material_id === material.material_id);
  if (idx >= 0) {
    product.BOM_embedded[idx] = entry;
  } else {
    product.BOM_embedded.push(entry);
  }

  product.markModified('BOM_embedded');
  await product.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'UPDATE_BOM', module: 'FINISHED_GOOD', recordId: productId });
  return product.toJSON();
};

export const removeBomComponentService = async (tenantId, productId, materialId, actorUserId) => {
  const product = await FinishedGood.findOne({ tenant_id: tenantId, product_id: productId });
  if (!product) throw new ApiError(404, 'Finished good not found.');

  const before = product.BOM_embedded.length;
  product.BOM_embedded = product.BOM_embedded.filter((b) => b.material_id !== materialId);
  if (product.BOM_embedded.length === before) {
    throw new ApiError(404, `BOM component '${materialId}' not found on product '${productId}'.`);
  }

  product.markModified('BOM_embedded');
  await product.save();
  await logAudit({ tenantId, userId: actorUserId, action: 'REMOVE_BOM', module: 'FINISHED_GOOD', recordId: productId });
  return product.toJSON();
};
