// Centralized calculation, formatting, and business-rule helpers for PaperFlow ERP

export const INDIAN_STATES = [
  { name: 'Rajasthan', code: '08' },
  { name: 'Delhi', code: '07' },
  { name: 'Gujarat', code: '24' },
  { name: 'Haryana', code: '06' },
  { name: 'Maharashtra', code: '27' },
  { name: 'Uttar Pradesh', code: '09' },
  { name: 'Madhya Pradesh', code: '23' },
  { name: 'Punjab', code: '03' },
  { name: 'Karnataka', code: '29' },
  { name: 'Tamil Nadu', code: '33' },
  { name: 'West Bengal', code: '19' },
  { name: 'Telangana', code: '36' },
];

export function getStateCode(stateName) {
  const found = INDIAN_STATES.find(
    (s) => s.name.toLowerCase() === String(stateName || '').trim().toLowerCase()
  );
  return found ? found.code : '08';
}

export function round2(val) {
  return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount, showDecimals = true) {
  const num = Number(amount || 0);
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(showDecimals ? round2(abs) : Math.round(abs));
  return `${num < 0 ? '-' : ''}₹${formatted}`;
}

export function formatQty(val, unit = '') {
  const num = Number(val || 0);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(round2(num));
  return unit ? `${formatted} ${unit}` : formatted;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + (String(dateStr).length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function genId(prefix = 'ID') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
}

// Convert numeric amount to Indian currency words (Crore / Lakh / Thousand / Hundred / Paise)
export function numberToIndianWords(amount) {
  const num = round2(Math.abs(Number(amount || 0)));
  if (num === 0) return 'Rupees Zero Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigits(n) {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
  }

  function threeDigits(n) {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    let str = '';
    if (h > 0) str += ones[h] + ' Hundred';
    if (rem > 0) str += (str ? ' ' : '') + twoDigits(rem);
    return str;
  }

  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);

  let rem = rupees;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  const rest = rem;

  const parts = [];
  if (crore > 0) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest > 0) parts.push(threeDigits(rest));

  let result = `Rupees ${parts.join(' ') || 'Zero'}`;
  if (paise > 0) {
    result += ` and ${twoDigits(paise)} Paise`;
  }
  return `${result} Only`;
}

// Centralized GST line calculation supporting inclusive/exclusive and intra/inter-state
export function calculateLineGST({
  qty = 0,
  rate = 0,
  discountPct = 0,
  gstRate = 0,
  taxInclusive = false,
  isInterState = false,
}) {
  const q = Number(qty || 0);
  const r = Number(rate || 0);
  const dPct = Math.max(0, Math.min(100, Number(discountPct || 0)));
  const gRate = Math.max(0, Number(gstRate || 0));

  const gross = q * r;
  const discountAmount = round2(gross * (dPct / 100));
  const afterDiscount = round2(gross - discountAmount);

  let taxableValue = 0;
  let totalTax = 0;
  let lineTotal = 0;

  if (taxInclusive && gRate > 0) {
    taxableValue = round2(afterDiscount / (1 + gRate / 100));
    totalTax = round2(afterDiscount - taxableValue);
    lineTotal = afterDiscount;
  } else {
    taxableValue = afterDiscount;
    totalTax = round2(taxableValue * (gRate / 100));
    lineTotal = round2(taxableValue + totalTax);
  }

  let cgstRate = 0;
  let sgstRate = 0;
  let igstRate = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (isInterState) {
    igstRate = gRate;
    igstAmount = totalTax;
  } else {
    cgstRate = gRate / 2;
    sgstRate = gRate / 2;
    cgstAmount = round2(totalTax / 2);
    sgstAmount = round2(totalTax - cgstAmount);
  }

  return {
    gross: round2(gross),
    discountPct: dPct,
    discountAmount,
    taxableValue,
    gstRate: gRate,
    cgstRate,
    sgstRate,
    igstRate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax,
    lineTotal,
  };
}

export function calculateDocumentTotals(items = [], partyState = 'Rajasthan', businessState = 'Rajasthan', taxInclusive = false) {
  const isInterState =
    String(partyState || '').trim().toLowerCase() !==
    String(businessState || '').trim().toLowerCase();

  let subTotal = 0;
  let totalDiscount = 0;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let rawGrandTotal = 0;

  const calculatedItems = items.map((item) => {
    const calc = calculateLineGST({
      qty: item.qty,
      rate: item.rate,
      discountPct: item.discountPct,
      gstRate: item.gstRate,
      taxInclusive,
      isInterState,
    });
    subTotal += calc.gross;
    totalDiscount += calc.discountAmount;
    taxableTotal += calc.taxableValue;
    cgstTotal += calc.cgstAmount;
    sgstTotal += calc.sgstAmount;
    igstTotal += calc.igstAmount;
    rawGrandTotal += calc.lineTotal;
    return { ...item, ...calc };
  });

  const taxTotal = round2(cgstTotal + sgstTotal + igstTotal);
  const grandTotal = Math.round(rawGrandTotal);
  const roundOff = round2(grandTotal - rawGrandTotal);

  return {
    items: calculatedItems,
    isInterState,
    subTotal: round2(subTotal),
    totalDiscount: round2(totalDiscount),
    taxableTotal: round2(taxableTotal),
    cgstTotal: round2(cgstTotal),
    sgstTotal: round2(sgstTotal),
    igstTotal: round2(igstTotal),
    taxTotal,
    rawGrandTotal: round2(rawGrandTotal),
    roundOff,
    grandTotal,
  };
}

// Group invoice tax totals by HSN + GST rate for Indian GST Tax Invoice summary
export function buildHsnTaxSummary(items = [], isInterState = false) {
  const map = new Map();
  items.forEach((item) => {
    const hsn = item.hsn || '4823';
    const rate = Number(item.gstRate || 0);
    const key = `${hsn}_${rate}`;
    if (!map.has(key)) {
      map.set(key, {
        hsn,
        gstRate: rate,
        taxableValue: 0,
        cgstRate: isInterState ? 0 : rate / 2,
        cgstAmount: 0,
        sgstRate: isInterState ? 0 : rate / 2,
        sgstAmount: 0,
        igstRate: isInterState ? rate : 0,
        igstAmount: 0,
        totalTax: 0,
      });
    }
    const row = map.get(key);
    row.taxableValue = round2(row.taxableValue + Number(item.taxableValue || 0));
    row.cgstAmount = round2(row.cgstAmount + Number(item.cgstAmount || 0));
    row.sgstAmount = round2(row.sgstAmount + Number(item.sgstAmount || 0));
    row.igstAmount = round2(row.igstAmount + Number(item.igstAmount || 0));
    row.totalTax = round2(row.totalTax + Number(item.totalTax || 0));
  });
  return Array.from(map.values());
}

// Next auto-increment invoice/doc number helper
export function getNextDocNumber(prefix, list, key = 'number') {
  let maxNum = 0;
  list.forEach((row) => {
    const str = String(row[key] || '');
    const m = str.match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

// Check raw material availability for a BOM & target output quantity (in pcs)
export function calculateBOMRequirements(bom, plannedQty, rawMaterials = []) {
  if (!bom) return { lines: [], allAvailable: false, totalEstimatedCost: 0 };
  const baseQty = Number(bom.outputQty || 1000);
  const ratio = Number(plannedQty || 0) / baseQty;
  let allAvailable = true;
  let totalEstimatedCost = 0;

  const lines = (bom.materials || []).map((mat) => {
    const rm = rawMaterials.find((r) => r.id === mat.materialId);
    const requiredQty = round2(Number(mat.qty || 0) * ratio);
    const availableQty = Number(rm?.stock || 0);
    const shortage = Math.max(0, round2(requiredQty - availableQty));
    const estCost = round2(requiredQty * Number(rm?.avgRate || 0));
    if (shortage > 0) allAvailable = false;
    totalEstimatedCost += estCost;
    return {
      materialId: mat.materialId,
      materialName: rm?.name || mat.materialName || 'Unknown Material',
      stockBucket: rm?.stockType || 'raw',
      unit: rm?.unit || mat.unit || 'Kg',
      requiredQty,
      availableQty,
      shortage,
      rate: Number(rm?.avgRate || 0),
      estCost,
    };
  });

  return {
    lines,
    allAvailable,
    totalEstimatedCost: round2(totalEstimatedCost),
  };
}

// Compute live KPIs strictly from persisted records (zero hardcoded numbers)
export function calculateDashboardKPIs(db) {
  const activeInvoices = (db.salesInvoices || []).filter((i) => i.status !== 'Cancelled');
  const activeSalesReturns = (db.salesReturns || []).filter((r) => r.status !== 'Cancelled');
  const activePurchases = (db.purchases || []).filter((p) => p.status !== 'Cancelled');
  const activePurchaseReturns = (db.purchaseReturns || []).filter((r) => r.status !== 'Cancelled');
  const expenses = db.expenses || [];
  const batches = db.productionBatches || [];

  const grossSales = activeInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0);
  const salesReturnsVal = activeSalesReturns.reduce((s, r) => s + Number(r.total || 0), 0);
  const netSales = round2(grossSales - salesReturnsVal);

  const grossPurchases = activePurchases.reduce((s, p) => s + Number(p.grandTotal || 0), 0);
  const purchaseReturnsVal = activePurchaseReturns.reduce((s, r) => s + Number(r.total || 0), 0);
  const netPurchases = round2(grossPurchases - purchaseReturnsVal);

  const totalExpenses = round2(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const netSalesTaxable = round2(activeInvoices.reduce((s, i) => s + Number(i.taxableTotal || 0), 0));
  const netPurchaseTaxable = round2(activePurchases.reduce((s, p) => s + Number(p.taxableTotal || 0), 0));
  const estimatedProfit = round2(netSalesTaxable - netPurchaseTaxable - totalExpenses - salesReturnsVal + purchaseReturnsVal);

  const totalReceivable = round2(
    activeInvoices.reduce((s, i) => s + Math.max(0, Number(i.grandTotal || 0) - Number(i.paidAmount || 0)), 0)
  );
  const totalPayable = round2(
    activePurchases.reduce((s, p) => s + Math.max(0, Number(p.grandTotal || 0) - Number(p.paidAmount || 0)), 0)
  );

  const totalProducedPcs = batches.reduce((s, b) => s + Number(b.approvedQty || 0), 0);
  const totalWastagePcs = batches.reduce((s, b) => s + Number(b.wastageQty || 0) + Number(b.rejectedQty || 0), 0);
  const totalPackedPkts = (db.packingRecords || []).reduce((s, p) => s + Number(p.packetsProduced || 0), 0);

  const rawMaterialStockValue = round2(
    (db.rawMaterials || [])
      .filter((m) => m.stockType === 'raw')
      .reduce((s, m) => s + Number(m.stock || 0) * Number(m.avgRate || 0), 0)
  );
  const packagingStockValue = round2(
    (db.rawMaterials || [])
      .filter((m) => m.stockType === 'packaging')
      .reduce((s, m) => s + Number(m.stock || 0) * Number(m.avgRate || 0), 0)
  );
  const finishedGoodsStockValue = round2(
    (db.finishedProducts || []).reduce(
      (s, p) => s + Number(p.packedStock || 0) * Number(p.sellingPrice || 0),
      0
    )
  );
  const finishedGoodsUnpackedPcs = (db.finishedProducts || []).reduce(
    (s, p) => s + Number(p.looseStock || 0),
    0
  );
  const finishedGoodsPackets = (db.finishedProducts || []).reduce(
    (s, p) => s + Number(p.packedStock || 0),
    0
  );

  const lowStockRaw = (db.rawMaterials || []).filter((m) => Number(m.stock || 0) <= Number(m.minStock || 0));
  const lowStockFG = (db.finishedProducts || []).filter((p) => Number(p.packedStock || 0) <= Number(p.minStock || 0));

  const outputGST = round2(activeInvoices.reduce((s, i) => s + Number(i.taxTotal || 0), 0));
  const inputGST = round2(activePurchases.reduce((s, p) => s + Number(p.taxTotal || 0), 0));

  return {
    grossSales: round2(grossSales),
    netSales,
    salesReturnsVal: round2(salesReturnsVal),
    grossPurchases: round2(grossPurchases),
    netPurchases,
    purchaseReturnsVal: round2(purchaseReturnsVal),
    totalExpenses,
    estimatedProfit,
    totalReceivable,
    totalPayable,
    totalProducedPcs,
    totalWastagePcs,
    totalPackedPkts,
    rawMaterialStockValue,
    packagingStockValue,
    finishedGoodsStockValue,
    finishedGoodsUnpackedPcs,
    finishedGoodsPackets,
    lowStockCount: lowStockRaw.length + lowStockFG.length,
    lowStockRaw,
    lowStockFG,
    outputGST,
    inputGST,
    netGSTPayable: round2(Math.max(0, outputGST - inputGST)),
    invoiceCount: activeInvoices.length,
    purchaseCount: activePurchases.length,
    activeBatchCount: batches.filter((b) => b.status !== 'Packed' && b.status !== 'Cancelled').length,
  };
}

// Compute live monthly Sales vs Purchase vs Production series from actual records
export function buildMonthlyAnalytics(db) {
  const map = new Map();
  const addMonth = (dateStr) => {
    if (!dateStr) return null;
    const d = new Date(dateStr + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return null;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    if (!map.has(key)) {
      map.set(key, { key, month: label, sales: 0, purchases: 0, expenses: 0, produced: 0, wastage: 0 });
    }
    return map.get(key);
  };

  (db.salesInvoices || [])
    .filter((i) => i.status !== 'Cancelled')
    .forEach((i) => {
      const bucket = addMonth(i.date);
      if (bucket) bucket.sales = round2(bucket.sales + Number(i.grandTotal || 0));
    });

  (db.purchases || [])
    .filter((p) => p.status !== 'Cancelled')
    .forEach((p) => {
      const bucket = addMonth(p.date);
      if (bucket) bucket.purchases = round2(bucket.purchases + Number(p.grandTotal || 0));
    });

  (db.expenses || []).forEach((e) => {
    const bucket = addMonth(e.date);
    if (bucket) bucket.expenses = round2(bucket.expenses + Number(e.amount || 0));
  });

  (db.productionBatches || []).forEach((b) => {
    const bucket = addMonth(b.date);
    if (bucket) {
      bucket.produced += Number(b.approvedQty || 0);
      bucket.wastage += Number(b.wastageQty || 0) + Number(b.rejectedQty || 0);
    }
  });

  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

// Check if master record is linked to any transactions (prevents unsafe deletion)
export function getLinkedReason(entityType, id, db) {
  if (entityType === 'customer') {
    if ((db.salesInvoices || []).some((i) => i.customerId === id)) return 'linked to GST invoices';
    if ((db.salesOrders || []).some((o) => o.customerId === id)) return 'linked to sales orders';
    if ((db.customerReceipts || []).some((r) => r.customerId === id)) return 'linked to payment receipts';
  }
  if (entityType === 'supplier') {
    if ((db.purchases || []).some((p) => p.supplierId === id)) return 'linked to purchase entries';
    if ((db.supplierPayments || []).some((p) => p.supplierId === id)) return 'linked to supplier payments';
  }
  if (entityType === 'rawMaterial') {
    if ((db.purchases || []).some((p) => (p.items || []).some((it) => it.itemId === id))) return 'used in purchase entries';
    if ((db.boms || []).some((b) => (b.materials || []).some((m) => m.materialId === id))) return 'used in a Bill of Materials';
    if ((db.stockLedger || []).some((l) => l.itemId === id && l.refType !== 'Opening')) return 'has stock ledger movements';
  }
  if (entityType === 'finishedProduct') {
    if ((db.salesInvoices || []).some((i) => (i.items || []).some((it) => it.productId === id))) return 'used in GST invoices';
    if ((db.salesOrders || []).some((o) => (o.items || []).some((it) => it.productId === id))) return 'used in sales orders';
    if ((db.boms || []).some((b) => b.productId === id)) return 'used in a Bill of Materials';
    if ((db.productionBatches || []).some((b) => b.productId === id)) return 'used in production batches';
  }
  if (entityType === 'category') {
    if ((db.finishedProducts || []).some((p) => p.categoryId === id)) return 'assigned to finished products';
    if ((db.rawMaterials || []).some((m) => m.categoryId === id)) return 'assigned to raw materials';
  }
  if (entityType === 'unit') {
    const unit = (db.units || []).find((u) => u.id === id);
    if (unit) {
      if ((db.rawMaterials || []).some((m) => m.unit === unit.symbol)) return 'used by raw materials';
      if ((db.finishedProducts || []).some((p) => p.packUnit === unit.symbol || p.baseUnit === unit.symbol)) return 'used by finished products';
    }
  }
  if (entityType === 'expenseCategory') {
    if ((db.expenses || []).some((e) => e.categoryId === id)) return 'used by expense entries';
  }
  if (entityType === 'bom') {
    if ((db.productionPlans || []).some((p) => p.bomId === id)) return 'used in production plans';
    if ((db.productionBatches || []).some((b) => b.bomId === id)) return 'used in production batches';
  }
  return null;
}

export function computeCustomerLedger(customerId, db) {
  const entries = [];
  const cust = (db.customers || []).find((c) => c.id === customerId);
  const opening = Number(cust?.openingBalance || 0);
  if (opening !== 0) {
    entries.push({
      id: `OPEN-${customerId}`,
      date: '2026-04-01',
      ref: 'OPENING',
      type: 'Opening Balance',
      debit: opening > 0 ? opening : 0,
      credit: opening < 0 ? Math.abs(opening) : 0,
    });
  }

  (db.salesInvoices || [])
    .filter((i) => i.customerId === customerId && i.status !== 'Cancelled')
    .forEach((i) => {
      entries.push({
        id: i.id,
        date: i.date,
        ref: i.number,
        type: 'GST Invoice',
        debit: Number(i.grandTotal || 0),
        credit: 0,
      });
    });

  (db.creditNotes || [])
    .filter((c) => c.customerId === customerId && c.status !== 'Cancelled')
    .forEach((c) => {
      entries.push({
        id: c.id,
        date: c.date,
        ref: c.number,
        type: 'Credit Note',
        debit: 0,
        credit: Number(c.amount || 0),
      });
    });

  (db.customerReceipts || [])
    .filter((r) => r.customerId === customerId)
    .forEach((r) => {
      entries.push({
        id: r.id,
        date: r.date,
        ref: r.receiptNo,
        type: `Receipt (${r.mode})`,
        debit: 0,
        credit: Number(r.amount || 0),
      });
    });

  entries.sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref));
  let running = 0;
  return entries.map((e) => {
    running = round2(running + e.debit - e.credit);
    return { ...e, balance: running };
  });
}

export function computeSupplierLedger(supplierId, db) {
  const entries = [];
  const sup = (db.suppliers || []).find((s) => s.id === supplierId);
  const opening = Number(sup?.openingBalance || 0);
  if (opening !== 0) {
    entries.push({
      id: `OPEN-${supplierId}`,
      date: '2026-04-01',
      ref: 'OPENING',
      type: 'Opening Balance',
      debit: opening < 0 ? Math.abs(opening) : 0,
      credit: opening > 0 ? opening : 0,
    });
  }

  (db.purchases || [])
    .filter((p) => p.supplierId === supplierId && p.status !== 'Cancelled')
    .forEach((p) => {
      entries.push({
        id: p.id,
        date: p.date,
        ref: p.number,
        type: 'Purchase Bill',
        debit: 0,
        credit: Number(p.grandTotal || 0),
      });
    });

  (db.purchaseReturns || [])
    .filter((r) => r.supplierId === supplierId && r.status !== 'Cancelled')
    .forEach((r) => {
      entries.push({
        id: r.id,
        date: r.date,
        ref: r.number,
        type: 'Purchase Return',
        debit: Number(r.total || 0),
        credit: 0,
      });
    });

  (db.supplierPayments || [])
    .filter((p) => p.supplierId === supplierId)
    .forEach((p) => {
      entries.push({
        id: p.id,
        date: p.date,
        ref: p.paymentNo,
        type: `Payment (${p.mode})`,
        debit: Number(p.amount || 0),
        credit: 0,
      });
    });

  entries.sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref));
  let running = 0;
  return entries.map((e) => {
    running = round2(running + e.credit - e.debit);
    return { ...e, balance: running };
  });
}

// Export rows as real CSV file download
export function exportToCSV(filename, headers, rows) {
  const escape = (v) => {
    const str = String(v ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
