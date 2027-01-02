/**
 * @file Manufacturing Financial Reporting & Profitability Service.
 * All calculations run dynamically in backend JavaScript from actual posted MongoDB records
 * (zero hardcoded/mock values, zero extra collections — preserves the approved 27-collection ERD).
 *
 * Key Accounting Rules Enforced:
 *  - Sales Revenue strictly EXCLUDES GST (taxable_amount minus approved sales returns)
 *  - Purchase Value derived from posted GRNs (never double-counted with material consumption)
 *  - COGS uses actual weighted-average / BOM manufacturing cost for SOLD quantity only
 *  - Unsold Finished Goods stay in Inventory Valuation, NEVER in COGS
 *  - Customer receipts & supplier payments are NEVER counted as revenue or expense
 *  - Missing operating expense data flags Net Profit as incomplete instead of inventing zeros
 */
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { SalesOrder } from '../models/SalesOrder.model.js';
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { Grn } from '../models/Grn.model.js';
import { WorkOrder } from '../models/WorkOrder.model.js';
import { MaterialIssue } from '../models/MaterialIssue.model.js';
import { ProductionEntry } from '../models/ProductionEntry.model.js';
import { ReturnDoc } from '../models/Return.model.js';
import { FinancialAdjustment } from '../models/FinancialAdjustment.model.js';
import { RawMaterial } from '../models/RawMaterial.model.js';
import { FinishedGood } from '../models/FinishedGood.model.js';
import { Customer } from '../models/Customer.model.js';
import { Supplier } from '../models/Supplier.model.js';
import { Payment } from '../models/Payment.model.js';
import { StockLedger } from '../models/StockLedger.model.js';
import { round2, round3, toNumber } from '../utils/pagination.js';
import { applyBranchFilter } from '../utils/branchScope.js';

// ---------------- Pure Testable Financial Math Helpers ----------------

export const computeWeightedAverageCost = (entries = [], fallbackCost = 0) => {
  let totalQty = 0;
  let totalValue = 0;
  for (const e of entries) {
    const q = Math.max(0, toNumber(e.qty));
    const c = Math.max(0, toNumber(e.unit_cost));
    if (q > 0 && c > 0) {
      totalQty += q;
      totalValue += q * c;
    }
  }
  if (totalQty > 0) {
    return {
      unit_cost: round2(totalValue / totalQty),
      total_qty: round3(totalQty),
      total_value: round2(totalValue),
      source: 'WEIGHTED_AVG_GRN',
      is_complete: true,
    };
  }
  const fb = Math.max(0, toNumber(fallbackCost));
  return {
    unit_cost: round2(fb),
    total_qty: 0,
    total_value: 0,
    source: fb > 0 ? 'MASTER_FALLBACK' : 'MISSING',
    is_complete: fb > 0,
  };
};

export const computeProfitabilityMetrics = ({
  grossSalesExGst = 0,
  salesReturnsExGst = 0,
  cogs = 0,
  operatingExpenses = 0,
  otherIncome = 0,
  otherExpenses = 0,
  hasExpenseData = false,
  hasIncompleteCosts = false,
}) => {
  const netRevenue = round2(Math.max(0, toNumber(grossSalesExGst) - toNumber(salesReturnsExGst)));
  const safeCogs = round2(Math.max(0, toNumber(cogs)));
  const grossProfit = round2(netRevenue - safeCogs);
  const grossMarginPct = netRevenue > 0 ? round2((grossProfit / netRevenue) * 100) : 0;
  const netProfit = round2(grossProfit - toNumber(operatingExpenses) + toNumber(otherIncome) - toNumber(otherExpenses));
  const netMarginPct = netRevenue > 0 ? round2((netProfit / netRevenue) * 100) : 0;

  return {
    gross_sales_ex_gst: round2(grossSalesExGst),
    sales_returns_ex_gst: round2(salesReturnsExGst),
    net_sales_revenue: netRevenue,
    cogs: safeCogs,
    gross_profit: grossProfit,
    gross_margin_pct: grossMarginPct,
    operating_expenses: round2(operatingExpenses),
    other_income: round2(otherIncome),
    other_expenses: round2(otherExpenses),
    net_profit: netProfit,
    net_margin_pct: netMarginPct,
    net_profit_complete: Boolean(hasExpenseData && !hasIncompleteCosts),
    has_incomplete_costs: Boolean(hasIncompleteCosts),
  };
};

export const reconcileInventoryMovement = ({
  openingQty = 0,
  qtyIn = 0,
  qtyOut = 0,
  openingValue = 0,
  capitalizedInValue = 0,
  consumedOutValue = 0,
  adjustmentValue = 0,
}) => ({
  opening_qty: round3(openingQty),
  qty_in: round3(qtyIn),
  qty_out: round3(qtyOut),
  closing_qty: round3(openingQty + qtyIn - qtyOut),
  opening_value: round2(openingValue),
  capitalized_in_value: round2(capitalizedInValue),
  consumed_out_value: round2(consumedOutValue),
  adjustment_value: round2(adjustmentValue),
  closing_value: round2(openingValue + capitalizedInValue - consumedOutValue + adjustmentValue),
});

export const resolveDateRange = (query = {}) => {
  const preset = String(query.preset || 'all').toLowerCase();
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (query.from_date || query.to_date) {
    return {
      preset: 'custom',
      from: query.from_date ? startOfDay(new Date(query.from_date)) : null,
      to: query.to_date ? endOfDay(new Date(query.to_date)) : null,
    };
  }
  if (preset === 'today') return { preset, from: startOfDay(now), to: endOfDay(now) };
  if (preset === 'week') {
    const start = new Date(now);
    start.setDate(now.getDate() - now.getDay());
    return { preset, from: startOfDay(start), to: endOfDay(now) };
  }
  if (preset === 'month') return { preset, from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now) };
  if (preset === 'quarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    return { preset, from: new Date(now.getFullYear(), qStartMonth, 1), to: endOfDay(now) };
  }
  if (preset === 'fy') {
    // Indian Financial Year: April 1 - March 31
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return { preset, from: new Date(fyStartYear, 3, 1), to: endOfDay(now) };
  }
  return { preset: 'all', from: null, to: null };
};

const addDateCond = (filter, field, range) => {
  if (range.from || range.to) {
    filter[field] = {};
    if (range.from) filter[field].$gte = range.from;
    if (range.to) filter[field].$lte = range.to;
  }
};

// ---------------- Shared Cost & Dataset Loader ----------------
const loadFinancialContext = async (tenantId, query = {}, authContext = null) => {
  const range = resolveDateRange(query);
  const baseFilter = { tenant_id: tenantId };
  if (authContext) applyBranchFilter(baseFilter, authContext, query.branch_id || null);
  else if (query.branch_id) baseFilter.branch_id = String(query.branch_id).trim();

  const invFilter = { ...baseFilter, status: 'POSTED' };
  addDateCond(invFilter, 'invoice_date', range);
  if (query.customer_id) invFilter.customer_id = String(query.customer_id).trim();

  const grnFilter = { ...baseFilter, status: { $ne: 'CANCELLED' } };
  addDateCond(grnFilter, 'received_date', range);

  const poFilter = { ...baseFilter, status: { $ne: 'CANCELLED' } };
  if (query.supplier_id) poFilter.supplier_id = String(query.supplier_id).trim();

  const soFilter = { ...baseFilter, status: { $ne: 'CANCELLED' } };
  addDateCond(soFilter, 'order_date', range);
  if (query.customer_id) soFilter.customer_id = String(query.customer_id).trim();

  const woFilter = { ...baseFilter, status: { $ne: 'CANCELLED' } };
  addDateCond(woFilter, 'work_order_date', range);

  const issFilter = { ...baseFilter, status: { $ne: 'CANCELLED' } };
  addDateCond(issFilter, 'issue_date', range);

  const prodFilter = { ...baseFilter, status: { $ne: 'CANCELLED' } };
  addDateCond(prodFilter, 'production_date', range);

  const retFilter = { ...baseFilter, status: { $in: ['APPROVED', 'COMPLETED'] } };
  addDateCond(retFilter, 'return_date', range);

  const adjFilter = { ...baseFilter, status: { $ne: 'CANCELLED' } };
  addDateCond(adjFilter, 'createdAt', range);

  const payFilter = { ...baseFilter, status: 'POSTED' };

  const [
    invoices,
    grnsAll,
    grnsPeriod,
    pos,
    salesOrders,
    workOrders,
    issues,
    productions,
    returns,
    adjustments,
    payments,
    rawMaterials,
    finishedGoods,
    customers,
    suppliers,
    ledgerAgg,
  ] = await Promise.all([
    SalesInvoice.find(invFilter).lean(),
    Grn.find({ ...baseFilter, status: { $ne: 'CANCELLED' } }).lean(),
    Grn.find(grnFilter).lean(),
    PurchaseOrder.find(poFilter).lean(),
    SalesOrder.find(soFilter).lean(),
    WorkOrder.find(woFilter).lean(),
    MaterialIssue.find(issFilter).lean(),
    ProductionEntry.find(prodFilter).lean(),
    ReturnDoc.find(retFilter).lean(),
    FinancialAdjustment.find(adjFilter).lean(),
    Payment.find(payFilter).lean(),
    RawMaterial.find({ tenant_id: tenantId }).lean(),
    FinishedGood.find({ tenant_id: tenantId }).lean(),
    Customer.find({ tenant_id: tenantId }).lean(),
    Supplier.find({ tenant_id: tenantId }).lean(),
    StockLedger.aggregate([
      { $match: { tenant_id: tenantId, ...(baseFilter.branch_id ? { branch_id: baseFilter.branch_id } : {}) } },
      {
        $group: {
          _id: { item_type: '$item_type', item_id: '$item_id' },
          total_in: { $sum: '$quantity_in' },
          total_out: { $sum: '$quantity_out' },
        },
      },
    ]),
  ]);

  const poMap = new Map(pos.map((p) => [p.po_id, p]));
  const custMap = new Map(customers.map((c) => [c.customer_id, c]));
  const supMap = new Map(suppliers.map((s) => [s.supplier_id, s]));
  const rmMap = new Map(rawMaterials.map((m) => [m.material_id, m]));
  const fgMap = new Map(finishedGoods.map((f) => [f.product_id, f]));
  const soMap = new Map(salesOrders.map((s) => [s.sales_order_id, s]));

  // Build weighted-average purchase cost per Raw Material from ALL non-cancelled GRNs
  const grnCostEntriesByMat = new Map();
  for (const g of grnsAll) {
    for (const item of g.received_items_embedded || []) {
      const list = grnCostEntriesByMat.get(item.material_id) || [];
      list.push({ qty: toNumber(item.received_qty), unit_cost: toNumber(item.unit_price) });
      grnCostEntriesByMat.set(item.material_id, list);
    }
  }

  const rmCostMap = new Map();
  let missingRmCostCount = 0;
  for (const rm of rawMaterials) {
    const info = computeWeightedAverageCost(
      grnCostEntriesByMat.get(rm.material_id) || [],
      toNumber(rm.price_per_unit || 0)
    );
    if (!info.is_complete) missingRmCostCount++;
    rmCostMap.set(rm.material_id, info);
  }

  // Stock balance map from immutable StockLedger
  const stockMap = new Map();
  for (const row of ledgerAgg) {
    const key = `${row._id.item_type}:${row._id.item_id}`;
    stockMap.set(key, {
      total_in: round3(toNumber(row.total_in)),
      total_out: round3(toNumber(row.total_out)),
      closing: round3(Math.max(0, toNumber(row.total_in) - toNumber(row.total_out))),
    });
  }

  // Derive Finished Good manufacturing unit cost from actual BOM + weighted-average RM cost
  const fgCostMap = new Map();
  let missingFgCostCount = 0;
  for (const fg of finishedGoods) {
    const bom = fg.BOM_embedded || [];
    let unitCost = 0;
    let complete = bom.length > 0;
    for (const b of bom) {
      const rmInfo = rmCostMap.get(b.material_id);
      const effQty = toNumber(b.quantity_per_unit) * (1 + toNumber(b.wastage_percent) / 100);
      if (!rmInfo || !rmInfo.is_complete) complete = false;
      unitCost += effQty * (rmInfo?.unit_cost || 0);
    }
    if (!complete) missingFgCostCount++;
    fgCostMap.set(fg.product_id, {
      unit_cost: round2(unitCost),
      is_complete: complete,
      source: bom.length > 0 ? 'BOM_WEIGHTED_AVG' : 'MISSING_BOM',
    });
  }

  // Filter GRNs by supplier_id if requested
  const filteredGrns = query.supplier_id
    ? grnsPeriod.filter((g) => (g.supplier_id || poMap.get(g.po_id)?.supplier_id) === query.supplier_id)
    : grnsPeriod;

  return {
    range,
    invoices,
    grns: filteredGrns,
    pos,
    salesOrders,
    workOrders,
    issues,
    productions,
    returns,
    adjustments,
    payments,
    rawMaterials,
    finishedGoods,
    custMap,
    supMap,
    rmMap,
    fgMap,
    poMap,
    soMap,
    rmCostMap,
    fgCostMap,
    stockMap,
    missingRmCostCount,
    missingFgCostCount,
    productFilter: query.product_id ? String(query.product_id).trim() : '',
  };
};

// ---------------- Report Builders ----------------

export const getFinancialReportService = async (tenantId, section, query = {}, authContext = null) => {
  const ctx = await loadFinancialContext(tenantId, query, authContext);
  const {
    range, invoices, grns, pos, salesOrders, workOrders, issues, productions,
    returns, adjustments, payments, rawMaterials, finishedGoods,
    custMap, supMap, rmMap, fgMap, poMap, soMap, rmCostMap, fgCostMap, stockMap,
    productFilter,
  } = ctx;

  // Core shared totals (strictly ex-GST for sales revenue; unsold FG NOT in COGS!)
  let grossSalesExGst = 0;
  let totalSalesGst = 0;
  let totalCogs = 0;
  let incompleteCogsFlag = false;

  for (const inv of invoices) {
    for (const it of inv.items_embedded || []) {
      if (productFilter && it.product_id !== productFilter) continue;
      const qty = toNumber(it.quantity);
      const taxable = toNumber(it.taxable_amount);
      const gst = toNumber(it.cgst) + toNumber(it.sgst) + toNumber(it.igst);
      grossSalesExGst += taxable;
      totalSalesGst += gst;
      const fgCost = fgCostMap.get(it.product_id);
      if (!fgCost || !fgCost.is_complete) incompleteCogsFlag = true;
      totalCogs += qty * (fgCost?.unit_cost || 0);
    }
  }

  const salesReturnsExGst = round2(
    returns
      .filter((r) => r.return_type === 'SALES_RETURN')
      .reduce((s, r) => s + toNumber(r.total_amount), 0)
  );

  // ReturnDoc stores ex-GST line totals; compute matching GST reversal from the linked SalesInvoice
  // so Net GST Collected and Receivables (incl. GST) reconcile to exact ₹0 on a full return.
  const invById = new Map(invoices.map((i) => [i.invoice_id, i]));
  const salesReturnGst = round2(
    returns
      .filter((r) => r.return_type === 'SALES_RETURN')
      .reduce((sum, r) => {
        const srcInv = invById.get(r.source_id);
        if (!srcInv) return sum;
        const invTaxable = toNumber(srcInv.taxable_amount);
        const invGst = toNumber(srcInv.cgst) + toNumber(srcInv.sgst) + toNumber(srcInv.igst);
        const fallbackRatio = invTaxable > 0 ? invGst / invTaxable : 0;
        let retGst = 0;
        for (const ri of r.items_embedded || []) {
          const lineTotal = toNumber(ri.line_total || toNumber(ri.quantity) * toNumber(ri.unit_price));
          const invLine = (srcInv.items_embedded || []).find((li) => li.product_id === ri.item_id);
          const lineRate = invLine ? toNumber(invLine.gst_rate) / 100 : fallbackRatio;
          retGst += lineTotal * lineRate;
        }
        return sum + retGst;
      }, 0)
  );
  const netSalesGst = round2(Math.max(0, totalSalesGst - salesReturnGst));
  const salesReturnsGrand = round2(salesReturnsExGst + salesReturnGst);

  const purchaseReturnsValue = round2(
    returns
      .filter((r) => r.return_type === 'PURCHASE_RETURN')
      .reduce((s, r) => s + toNumber(r.total_amount), 0)
  );

  const totalPurchaseValue = round2(Math.max(0, grns.reduce((s, g) => s + toNumber(g.bill_amount), 0) - purchaseReturnsValue));
  const totalMaterialConsumptionCost = round2(
    issues.reduce(
      (s, iss) =>
        s +
        (iss.materials_embedded || []).reduce((ms, mi) => {
          const rmInfo = rmCostMap.get(mi.material_id);
          return ms + toNumber(mi.issued_qty) * (rmInfo?.unit_cost || 0);
        }, 0),
      0
    )
  );

  const totalInvoicedGrand = round2(invoices.reduce((s, i) => s + toNumber(i.grand_total), 0));
  const totalCustomerReceipts = round2(
    payments.filter((p) => p.payment_type === 'CUSTOMER_RECEIPT').reduce((s, p) => s + toNumber(p.amount), 0)
  );
  const totalSupplierPayments = round2(
    payments.filter((p) => p.payment_type === 'SUPPLIER_PAYMENT').reduce((s, p) => s + toNumber(p.amount), 0)
  );
  const receivables = round2(Math.max(0, totalInvoicedGrand - totalCustomerReceipts - salesReturnsGrand));
  const payables = round2(Math.max(0, totalPurchaseValue - totalSupplierPayments));

  const rmInventoryValue = round2(
    rawMaterials.reduce((s, rm) => {
      const bal = stockMap.get(`RAW_MATERIAL:${rm.material_id}`)?.closing || 0;
      return s + bal * (rmCostMap.get(rm.material_id)?.unit_cost || 0);
    }, 0)
  );
  const fgInventoryValue = round2(
    finishedGoods.reduce((s, fg) => {
      const bal = stockMap.get(`FINISHED_GOOD:${fg.product_id}`)?.closing || 0;
      return s + bal * (fgCostMap.get(fg.product_id)?.unit_cost || 0);
    }, 0)
  );

  // Financial adjustments (credit/debit notes + miscellaneous/custom operating expenses)
  let operatingExpenses = 0;
  let otherIncome = 0;
  let otherExpenses = 0;
  for (const adj of adjustments) {
    const amt = toNumber(adj.taxable_amount || adj.total_amount || 0);
    const t = String(adj.adjustment_type || '').toUpperCase();
    if (['SUPPLIER_CREDIT', 'OTHER_INCOME'].includes(t)) otherIncome += amt;
    else if (t === 'CUSTOMER_CREDIT' || t === 'CUSTOMER_DEBIT' || t === 'SUPPLIER_DEBIT') otherExpenses += amt;
    else operatingExpenses += amt;
  }

  const pnl = computeProfitabilityMetrics({
    grossSalesExGst,
    salesReturnsExGst,
    cogs: totalCogs,
    operatingExpenses,
    otherIncome,
    otherExpenses,
    hasExpenseData: operatingExpenses > 0,
    hasIncompleteCosts: incompleteCogsFlag,
  });

  // ---- SECTION: OVERVIEW ----
  if (section === 'overview') {
    const monthlyMap = new Map();
    const bucket = (d) => {
      const dt = new Date(d || Date.now());
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    };
    for (const inv of invoices) {
      const k = bucket(inv.invoice_date);
      if (!monthlyMap.has(k)) monthlyMap.set(k, { month: k, revenue: 0, cost: 0, profit: 0 });
      const b = monthlyMap.get(k);
      b.revenue = round2(b.revenue + toNumber(inv.taxable_amount));
      for (const it of inv.items_embedded || []) {
        b.cost = round2(b.cost + toNumber(it.quantity) * (fgCostMap.get(it.product_id)?.unit_cost || 0));
      }
      b.profit = round2(b.revenue - b.cost);
    }
    for (const ret of returns) {
      if (ret.return_type !== 'SALES_RETURN') continue;
      const k = bucket(ret.return_date);
      if (!monthlyMap.has(k)) monthlyMap.set(k, { month: k, revenue: 0, cost: 0, profit: 0 });
      const b = monthlyMap.get(k);
      b.revenue = round2(Math.max(0, b.revenue - toNumber(ret.total_amount)));
      b.profit = round2(b.revenue - b.cost);
    }

    return {
      section,
      range,
      summary: {
        sales_revenue_ex_gst: pnl.net_sales_revenue,
        sales_gst_collected: netSalesGst,
        purchase_value: totalPurchaseValue,
        production_cost: totalMaterialConsumptionCost,
        cogs: pnl.cogs,
        gross_profit: pnl.gross_profit,
        gross_margin_pct: pnl.gross_margin_pct,
        net_profit: pnl.net_profit,
        net_profit_complete: pnl.net_profit_complete,
        receivables,
        payables,
        rm_inventory_value: rmInventoryValue,
        fg_inventory_value: fgInventoryValue,
        total_inventory_value: round2(rmInventoryValue + fgInventoryValue),
        has_incomplete_costs: incompleteCogsFlag,
      },
      charts: {
        monthly: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
      },
    };
  }

  // ---- SECTION: PURCHASE ANALYSIS ----
  if (section === 'purchase') {
    const bySupplier = new Map();
    const byMaterial = new Map();
    const grnRows = [];

    for (const g of grns) {
      const po = poMap.get(g.po_id);
      const supId = g.supplier_id || po?.supplier_id || 'UNKNOWN';
      const supName = supMap.get(supId)?.supplier_name || supId;
      const freight = toNumber(po?.freight_charges || 0);
      const billAmt = toNumber(g.bill_amount);

      if (!bySupplier.has(supId)) {
        bySupplier.set(supId, { supplier_id: supId, supplier_name: supName, grn_count: 0, total_value: 0, freight: 0 });
      }
      const sRow = bySupplier.get(supId);
      sRow.grn_count++;
      sRow.total_value = round2(sRow.total_value + billAmt);
      sRow.freight = round2(sRow.freight + freight);

      for (const it of g.received_items_embedded || []) {
        const qty = toNumber(it.received_qty);
        const val = round2(qty * toNumber(it.unit_price));
        if (!byMaterial.has(it.material_id)) {
          byMaterial.set(it.material_id, {
            material_id: it.material_id,
            material_name: it.material_name || rmMap.get(it.material_id)?.material_name || it.material_id,
            unit: it.unit || rmMap.get(it.material_id)?.unit || '',
            total_qty: 0,
            total_value: 0,
            weighted_avg_cost: rmCostMap.get(it.material_id)?.unit_cost || 0,
          });
        }
        const mRow = byMaterial.get(it.material_id);
        mRow.total_qty = round3(mRow.total_qty + qty);
        mRow.total_value = round2(mRow.total_value + val);
      }

      grnRows.push({
        grn_number: g.grn_number,
        po_number: po?.po_number || g.po_id,
        supplier_name: supName,
        received_date: g.received_date,
        bill_number: g.supplier_bill_number,
        bill_amount: billAmt,
        freight,
        status: g.status,
      });
    }

    return {
      section,
      range,
      summary: { total_purchase_value: totalPurchaseValue, total_grns: grns.length, payables },
      by_supplier: Array.from(bySupplier.values()),
      by_material: Array.from(byMaterial.values()),
      grn_rows: grnRows,
    };
  }

  // ---- SECTION: PRODUCTION COSTING ----
  if (section === 'production') {
    const issueByWo = new Map();
    for (const iss of issues) {
      let cost = 0;
      let qty = 0;
      for (const mi of iss.materials_embedded || []) {
        qty += toNumber(mi.issued_qty);
        cost += toNumber(mi.issued_qty) * (rmCostMap.get(mi.material_id)?.unit_cost || 0);
      }
      const prev = issueByWo.get(iss.work_order_id) || { cost: 0, qty: 0 };
      issueByWo.set(iss.work_order_id, { cost: round2(prev.cost + cost), qty: round3(prev.qty + qty) });
    }

    const rejByWo = new Map();
    for (const p of productions) {
      const prev = rejByWo.get(p.work_order_id) || { produced: 0, rejected: 0 };
      rejByWo.set(p.work_order_id, {
        produced: round3(prev.produced + toNumber(p.produced_qty)),
        rejected: round3(prev.rejected + toNumber(p.rejected_qty)),
      });
    }

    const rows = workOrders.map((wo) => {
      const estBomCost = round2(
        (wo.BOM_snapshot_embedded || []).reduce(
          (s, b) => s + toNumber(b.required_qty) * (rmCostMap.get(b.material_id)?.unit_cost || 0),
          0
        )
      );
      const iss = issueByWo.get(wo.work_order_id) || { cost: 0, qty: 0 };
      const prod = rejByWo.get(wo.work_order_id) || { produced: 0, rejected: 0 };
      const firstItem = (wo.production_items_embedded || [])[0];
      const fg = fgMap.get(firstItem?.product_id);
      const ppp = Number(fg?.pieces_per_pack || 1) || 1;
      const actualCost = iss.cost;
      const costPerPiece = prod.produced > 0 ? round2(actualCost / prod.produced) : 0;
      const costPerPack = round2(costPerPiece * ppp);
      const variance = round2(actualCost - estBomCost);

      return {
        work_order_number: wo.work_order_number,
        product_name: firstItem?.product_name || '—',
        planned_qty: toNumber(wo.planned_qty),
        produced_qty: prod.produced,
        rejected_qty: prod.rejected,
        estimated_bom_cost: estBomCost,
        actual_material_cost: actualCost,
        variance,
        cost_per_piece: costPerPiece,
        cost_per_pack: costPerPack,
        status: wo.status,
      };
    });

    return {
      section,
      range,
      summary: { total_work_orders: rows.length, total_material_cost: totalMaterialConsumptionCost },
      rows,
    };
  }

  // ---- SECTION: SALES & REVENUE ANALYSIS ----
  if (section === 'sales') {
    const byCustomer = new Map();
    const byProduct = new Map();
    const invoiceRows = [];

    for (const inv of invoices) {
      const custName = custMap.get(inv.customer_id)?.customer_name || inv.customer_id;
      const taxable = toNumber(inv.taxable_amount);
      const gst = toNumber(inv.CGST) + toNumber(inv.SGST) + toNumber(inv.IGST);
      if (!byCustomer.has(inv.customer_id)) {
        byCustomer.set(inv.customer_id, { customer_id: inv.customer_id, customer_name: custName, invoices: 0, revenue_ex_gst: 0, gst: 0, grand_total: 0 });
      }
      const c = byCustomer.get(inv.customer_id);
      c.invoices++;
      c.revenue_ex_gst = round2(c.revenue_ex_gst + taxable);
      c.gst = round2(c.gst + gst);
      c.grand_total = round2(c.grand_total + toNumber(inv.grand_total));

      for (const it of inv.items_embedded || []) {
        if (productFilter && it.product_id !== productFilter) continue;
        if (!byProduct.has(it.product_id)) {
          byProduct.set(it.product_id, { product_id: it.product_id, product_name: it.product_name || it.product_id, unit: it.unit || '', qty_sold: 0, revenue_ex_gst: 0, avg_price: 0 });
        }
        const p = byProduct.get(it.product_id);
        p.qty_sold = round3(p.qty_sold + toNumber(it.quantity));
        p.revenue_ex_gst = round2(p.revenue_ex_gst + toNumber(it.taxable_amount));
        p.avg_price = p.qty_sold > 0 ? round2(p.revenue_ex_gst / p.qty_sold) : 0;
      }

      invoiceRows.push({
        invoice_number: inv.invoice_number,
        invoice_date: inv.invoice_date,
        customer_name: custName,
        sales_order_number: soMap.get(inv.sales_order_id)?.order_number || '—',
        revenue_ex_gst: taxable,
        gst: round2(gst),
        grand_total: toNumber(inv.grand_total),
        status: inv.status,
      });
    }

    return {
      section,
      range,
      summary: { gross_sales_ex_gst: round2(grossSalesExGst), sales_returns_ex_gst: salesReturnsExGst, net_sales_revenue: pnl.net_sales_revenue, total_gst: netSalesGst, sales_return_gst: salesReturnGst },
      by_customer: Array.from(byCustomer.values()),
      by_product: Array.from(byProduct.values()),
      invoices: invoiceRows,
    };
  }

  // ---- SECTION: PRODUCT-WISE PROFITABILITY ----
  if (section === 'product-profitability') {
    const map = new Map();
    for (const inv of invoices) {
      for (const it of inv.items_embedded || []) {
        if (productFilter && it.product_id !== productFilter) continue;
        const fg = fgMap.get(it.product_id);
        const fgCost = fgCostMap.get(it.product_id) || { unit_cost: 0, is_complete: false };
        if (!map.has(it.product_id)) {
          map.set(it.product_id, {
            product_id: it.product_id,
            product_name: it.product_name || fg?.product_name || it.product_id,
            selling_unit: fg?.selling_unit || it.unit || 'PCS',
            qty_sold: 0,
            revenue_ex_gst: 0,
            unit_cost: fgCost.unit_cost,
            cost_complete: fgCost.is_complete,
            cogs: 0,
            gross_profit: 0,
            gross_margin_pct: 0,
            avg_selling_price: 0,
            profit_per_unit: 0,
          });
        }
        const r = map.get(it.product_id);
        const qty = toNumber(it.quantity);
        r.qty_sold = round3(r.qty_sold + qty);
        r.revenue_ex_gst = round2(r.revenue_ex_gst + toNumber(it.taxable_amount));
        r.cogs = round2(r.cogs + qty * fgCost.unit_cost);
      }
    }

    const rows = Array.from(map.values()).map((r) => {
      const grossProfit = round2(r.revenue_ex_gst - r.cogs);
      return {
        ...r,
        avg_selling_price: r.qty_sold > 0 ? round2(r.revenue_ex_gst / r.qty_sold) : 0,
        gross_profit: grossProfit,
        profit_per_unit: r.qty_sold > 0 ? round2(grossProfit / r.qty_sold) : 0,
        gross_margin_pct: r.revenue_ex_gst > 0 ? round2((grossProfit / r.revenue_ex_gst) * 100) : 0,
      };
    });

    return { section, range, summary: { total_revenue: pnl.net_sales_revenue, total_cogs: pnl.cogs, gross_profit: pnl.gross_profit, gross_margin_pct: pnl.gross_margin_pct, has_incomplete_costs: incompleteCogsFlag }, rows };
  }

  // ---- SECTION: ORDER-WISE PROFITABILITY ----
  if (section === 'order-profitability') {
    const invBySo = new Map();
    for (const inv of invoices) {
      if (!inv.sales_order_id) continue;
      const list = invBySo.get(inv.sales_order_id) || [];
      list.push(inv);
      invBySo.set(inv.sales_order_id, list);
    }

    const rows = salesOrders.map((so) => {
      const linkedInvs = invBySo.get(so.sales_order_id) || [];
      let rev = 0;
      let cogs = 0;
      let invQty = 0;
      let incomplete = false;
      for (const inv of linkedInvs) {
        for (const it of inv.items_embedded || []) {
          invQty = round3(invQty + toNumber(it.quantity));
          rev = round2(rev + toNumber(it.taxable_amount));
          const fc = fgCostMap.get(it.product_id);
          if (!fc || !fc.is_complete) incomplete = true;
          cogs = round2(cogs + toNumber(it.quantity) * (fc?.unit_cost || 0));
        }
      }
      const orderedQty = round3((so.items_embedded || []).reduce((s, i) => s + toNumber(i.ordered_qty), 0));
      const gp = round2(rev - cogs);
      return {
        sales_order_number: so.order_number,
        customer_name: custMap.get(so.customer_id)?.customer_name || so.customer_id,
        ordered_qty: orderedQty,
        invoiced_qty: invQty,
        net_sales_revenue: rev,
        cogs,
        gross_profit: gp,
        gross_margin_pct: rev > 0 ? round2((gp / rev) * 100) : 0,
        cost_complete: !incomplete,
        status: so.status,
      };
    });

    return { section, range, summary: { total_orders: rows.length, gross_profit: pnl.gross_profit }, rows };
  }

  // ---- SECTION: PROFIT & LOSS STATEMENT ----
  if (section === 'pnl') {
    return {
      section,
      range,
      statement: pnl,
      notes: [
        'Sales revenue strictly excludes GST (computed from taxable line values).',
        'Raw material purchases and material consumption are never double-counted; only COGS of sold goods is deducted.',
        'Customer receipts and supplier payments are balance-sheet cash flows and excluded from Profit & Loss.',
        ...(pnl.net_profit_complete ? [] : ['Net Profit is marked INCOMPLETE because no standalone operating expense ledger exists in the 27-collection schema.']),
        ...(incompleteCogsFlag ? ['Some products are missing BOM or GRN weighted-average costs; Gross Profit may be overstated until costs are recorded.'] : []),
      ],
    };
  }

  // ---- SECTION: INVENTORY VALUATION ----
  if (section === 'inventory-valuation') {
    const rmRows = rawMaterials.map((rm) => {
      const st = stockMap.get(`RAW_MATERIAL:${rm.material_id}`) || { total_in: 0, total_out: 0, closing: 0 };
      const ci = rmCostMap.get(rm.material_id) || { unit_cost: 0, source: 'MISSING', is_complete: false };
      return {
        item_type: 'RAW_MATERIAL',
        code: rm.item_code || rm.material_id,
        name: rm.material_name,
        unit: rm.unit,
        total_in: st.total_in,
        total_out: st.total_out,
        closing_qty: st.closing,
        weighted_avg_cost: ci.unit_cost,
        cost_source: ci.source,
        closing_value: round2(st.closing * ci.unit_cost),
      };
    });
    const fgRows = finishedGoods.map((fg) => {
      const st = stockMap.get(`FINISHED_GOOD:${fg.product_id}`) || { total_in: 0, total_out: 0, closing: 0 };
      const ci = fgCostMap.get(fg.product_id) || { unit_cost: 0, source: 'MISSING', is_complete: false };
      return {
        item_type: 'FINISHED_GOOD',
        code: fg.item_code || fg.product_id,
        name: fg.product_name,
        unit: fg.base_unit || fg.unit,
        total_in: st.total_in,
        total_out: st.total_out,
        closing_qty: st.closing,
        weighted_avg_cost: ci.unit_cost,
        cost_source: ci.source,
        closing_value: round2(st.closing * ci.unit_cost),
      };
    });

    return {
      section,
      range,
      summary: {
        rm_inventory_value: rmInventoryValue,
        fg_inventory_value: fgInventoryValue,
        total_inventory_value: round2(rmInventoryValue + fgInventoryValue),
        missing_rm_costs: ctx.missingRmCostCount,
        missing_fg_costs: ctx.missingFgCostCount,
      },
      raw_materials: rmRows,
      finished_goods: fgRows,
    };
  }

  return { section, range, summary: pnl };
};
