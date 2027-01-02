/**
 * @file Dashboard and reporting aggregation service
 * Computes all KPIs and reports directly from live MongoDB collections (no mock data).
 */
import { Customer } from '../models/Customer.model.js';
import { Supplier } from '../models/Supplier.model.js';
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { Grn } from '../models/Grn.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { StockLedger } from '../models/StockLedger.model.js';
import { QcInspection } from '../models/QcInspection.model.js';
import { WorkOrder } from '../models/WorkOrder.model.js';
import { Packaging } from '../models/Packaging.model.js';
import { DeliveryRegister } from '../models/DeliveryRegister.model.js';
import { Payment } from '../models/Payment.model.js';
import { ReturnDoc } from '../models/Return.model.js';
import { FinancialAdjustment } from '../models/FinancialAdjustment.model.js';
import { round2, round3, toNumber } from '../utils/pagination.js';
import { applyBranchFilter } from '../utils/branchScope.js';

const buildDateFilter = (field, query) => {
  if (!query.from_date && !query.to_date) return {};
  const range = {};
  if (query.from_date) range.$gte = new Date(query.from_date);
  if (query.to_date) range.$lte = new Date(query.to_date);
  return { [field]: range };
};

export const getDashboardSummaryService = async (tenantId, query = {}, authContext = null) => {
  const base = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(base, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    base.branch_id = String(query.branch_id).trim();
  }

  const [
    totalCustomers,
    totalSuppliers,
    poAgg,
    salesAgg,
    stockAgg,
    pendingQc,
    rejectedQcAgg,
    pendingWorkOrders,
    wipWorkOrders,
    packagingAgg,
    pendingDeliveries,
    customerReceiptsAgg,
    supplierPaymentsAgg,
    grnBillsAgg,
    salesReturnsList,
    purchaseReturnsAgg,
    custAdjAgg,
    suppAdjAgg,
  ] = await Promise.all([
    Customer.countDocuments({ tenant_id: tenantId, status: 'ACTIVE' }),
    Supplier.countDocuments({ tenant_id: tenantId, status: 'ACTIVE' }),
    PurchaseOrder.aggregate([
      { $match: { ...base, status: { $ne: 'CANCELLED' } } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$total_amount' } } },
    ]),
    SalesInvoice.aggregate([
      { $match: { ...base, status: 'POSTED' } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$grand_total' } } },
    ]),
    StockLedger.aggregate([
      { $match: base },
      {
        $group: {
          _id: '$item_type',
          total_in: { $sum: '$quantity_in' },
          total_out: { $sum: '$quantity_out' },
        },
      },
    ]),
    QcInspection.countDocuments({ ...base, status: 'PENDING' }),
    QcInspection.aggregate([
      { $match: { ...base, status: { $in: ['APPROVED', 'REJECTED'] } } },
      { $group: { _id: null, total_rejected: { $sum: '$rejected_qty' } } },
    ]),
    WorkOrder.countDocuments({ ...base, status: 'PENDING' }),
    WorkOrder.countDocuments({ ...base, status: 'WORK_IN_PROCESS' }),
    Packaging.aggregate([
      { $match: { ...base, status: 'PACKED' } },
      { $group: { _id: null, count: { $sum: 1 }, total_packed: { $sum: '$packed_qty' } } },
    ]),
    DeliveryRegister.countDocuments({ ...base, delivery_status: { $in: ['PENDING', 'IN_TRANSIT'] } }),
    Payment.aggregate([
      { $match: { ...base, payment_type: 'CUSTOMER_RECEIPT', status: 'POSTED' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Payment.aggregate([
      { $match: { ...base, payment_type: 'SUPPLIER_PAYMENT', status: 'POSTED' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Grn.aggregate([
      { $match: { ...base, status: { $ne: 'CANCELLED' } } },
      { $group: { _id: null, total: { $sum: '$bill_amount' } } },
    ]),
    ReturnDoc.find(
      { ...base, return_type: 'SALES_RETURN', status: { $in: ['APPROVED', 'COMPLETED'] } },
      { source_id: 1, total_amount: 1, items_embedded: 1 }
    ).lean(),
    ReturnDoc.aggregate([
      { $match: { ...base, return_type: 'PURCHASE_RETURN', status: { $in: ['APPROVED', 'COMPLETED'] } } },
      { $group: { _id: null, total: { $sum: '$total_amount' } } },
    ]),
    FinancialAdjustment.aggregate([
      { $match: { ...base, adjustment_type: { $in: ['CUSTOMER_DEBIT', 'CUSTOMER_CREDIT'] }, status: 'POSTED' } },
      { $group: { _id: '$adjustment_type', total: { $sum: '$amount' } } },
    ]),
    FinancialAdjustment.aggregate([
      { $match: { ...base, adjustment_type: { $in: ['SUPPLIER_DEBIT', 'SUPPLIER_CREDIT'] }, status: 'POSTED' } },
      { $group: { _id: '$adjustment_type', total: { $sum: '$amount' } } },
    ]),
  ]);

  const stockMap = {};
  for (const s of stockAgg) {
    stockMap[s._id] = round3(toNumber(s.total_in) - toNumber(s.total_out));
  }

  const totalSales = salesAgg.length ? round2(toNumber(salesAgg[0].total)) : 0;
  const totalReceipts = customerReceiptsAgg.length ? round2(toNumber(customerReceiptsAgg[0].total)) : 0;

  // ReturnDoc stores ex-GST amounts; include matching GST reversal from the source SalesInvoice
  // so GST-inclusive Dashboard totals & Customer Outstanding reconcile to ₹0 on a full return.
  const totalSalesReturnsExGst = round2(salesReturnsList.reduce((s, r) => s + toNumber(r.total_amount), 0));
  let totalSalesReturnGst = 0;
  if (salesReturnsList.length > 0) {
    const srcIds = [...new Set(salesReturnsList.map((r) => r.source_id).filter(Boolean))];
    const srcInvs = srcIds.length
      ? await SalesInvoice.find(
          { tenant_id: tenantId, invoice_id: { $in: srcIds } },
          { invoice_id: 1, taxable_amount: 1, cgst: 1, sgst: 1, igst: 1, items_embedded: 1 }
        ).lean()
      : [];
    const invMap = new Map(srcInvs.map((inv) => [inv.invoice_id, inv]));
    for (const r of salesReturnsList) {
      const srcInv = invMap.get(r.source_id);
      if (!srcInv) continue;
      const invTaxable = toNumber(srcInv.taxable_amount);
      const invGst = toNumber(srcInv.cgst) + toNumber(srcInv.sgst) + toNumber(srcInv.igst);
      const fallbackRatio = invTaxable > 0 ? invGst / invTaxable : 0;
      for (const ri of r.items_embedded || []) {
        const lineTotal = toNumber(ri.line_total || toNumber(ri.quantity) * toNumber(ri.unit_price));
        const invLine = (srcInv.items_embedded || []).find((li) => li.product_id === ri.item_id);
        const lineRate = invLine ? toNumber(invLine.gst_rate) / 100 : fallbackRatio;
        totalSalesReturnGst += lineTotal * lineRate;
      }
    }
    totalSalesReturnGst = round2(totalSalesReturnGst);
  }
  const totalSalesReturns = round2(totalSalesReturnsExGst + totalSalesReturnGst);
  const custDebitAdj = toNumber(custAdjAgg.find((a) => a._id === 'CUSTOMER_DEBIT')?.total);
  const custCreditAdj = toNumber(custAdjAgg.find((a) => a._id === 'CUSTOMER_CREDIT')?.total);

  const totalGrnBills = grnBillsAgg.length ? round2(toNumber(grnBillsAgg[0].total)) : 0;
  const totalSupplierPayments = supplierPaymentsAgg.length ? round2(toNumber(supplierPaymentsAgg[0].total)) : 0;
  const totalPurchaseReturns = purchaseReturnsAgg.length ? round2(toNumber(purchaseReturnsAgg[0].total)) : 0;
  const suppDebitAdj = toNumber(suppAdjAgg.find((a) => a._id === 'SUPPLIER_DEBIT')?.total);
  const suppCreditAdj = toNumber(suppAdjAgg.find((a) => a._id === 'SUPPLIER_CREDIT')?.total);

  return {
    total_customers: totalCustomers,
    total_suppliers: totalSuppliers,
    purchase_summary: {
      count: poAgg.length ? poAgg[0].count : 0,
      gross_amount: poAgg.length ? round2(toNumber(poAgg[0].total)) : 0,
      returns_amount: totalPurchaseReturns,
      total_amount: round2(Math.max(0, (poAgg.length ? toNumber(poAgg[0].total) : 0) - totalPurchaseReturns)),
    },
    sales_summary: {
      count: salesAgg.length ? salesAgg[0].count : 0,
      gross_amount: totalSales,
      returns_amount: totalSalesReturns,
      total_amount: round2(Math.max(0, totalSales - totalSalesReturns)),
    },
    raw_material_stock: stockMap.RAW_MATERIAL || 0,
    finished_goods_stock: stockMap.FINISHED_GOOD || 0,
    pending_qc: pendingQc,
    rejected_stock: rejectedQcAgg.length ? round3(toNumber(rejectedQcAgg[0].total_rejected)) : 0,
    pending_production: pendingWorkOrders,
    work_in_progress: wipWorkOrders,
    packaging_summary: {
      batches: packagingAgg.length ? packagingAgg[0].count : 0,
      total_packed: packagingAgg.length ? round3(toNumber(packagingAgg[0].total_packed)) : 0,
    },
    pending_deliveries: pendingDeliveries,
    customer_outstanding: round2(Math.max(0, totalSales + custDebitAdj - totalReceipts - totalSalesReturns - custCreditAdj)),
    supplier_outstanding: round2(Math.max(0, totalGrnBills + suppCreditAdj - totalSupplierPayments - totalPurchaseReturns - suppDebitAdj)),
  };
};

export const getReportService = async (tenantId, reportType, query = {}, authContext = null) => {
  const base = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(base, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    base.branch_id = String(query.branch_id).trim();
  }
  if (query.status) base.status = String(query.status).toUpperCase();

  switch (reportType) {
    case 'purchases':
      return PurchaseOrder.find({ ...base, ...buildDateFilter('po_date', query) }).sort({ po_date: -1 }).limit(500).then((r) => r.map((d) => d.toJSON()));
    case 'sales':
      return SalesInvoice.find({ ...base, ...buildDateFilter('invoice_date', query) }).sort({ invoice_date: -1 }).limit(500).then((r) => r.map((d) => d.toJSON()));
    case 'qc':
      return QcInspection.find({ ...base, ...buildDateFilter('createdAt', query) }).sort({ createdAt: -1 }).limit(500).then((r) => r.map((d) => d.toJSON()));
    case 'production':
      return WorkOrder.find({ ...base, ...buildDateFilter('createdAt', query) }).sort({ createdAt: -1 }).limit(500).then((r) => r.map((d) => d.toJSON()));
    case 'returns':
      return ReturnDoc.find({ ...base, ...buildDateFilter('return_date', query) }).sort({ return_date: -1 }).limit(500).then((r) => r.map((d) => d.toJSON()));
    case 'payments':
      return Payment.find({ ...base, ...buildDateFilter('payment_date', query) }).sort({ payment_date: -1 }).limit(500).then((r) => r.map((d) => d.toJSON()));
    case 'adjustments':
      return FinancialAdjustment.find({ ...base, ...buildDateFilter('adjustment_date', query) }).sort({ adjustment_date: -1 }).limit(500).then((r) => r.map((d) => d.toJSON()));
    case 'deliveries':
      return DeliveryRegister.find({ ...base, ...buildDateFilter('delivery_date', query) }).sort({ delivery_date: -1 }).limit(500).then((r) => r.map((d) => d.toJSON()));
    default:
      return null;
  }
};
