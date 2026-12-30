/**
 * @file Indian GST Tax Invoice engine:
 *  - Single source of truth for invoice metadata, Indian words, and HSN/SAC tax summary
 *  - Genuine multi-page A4 vector PDF generator (jsPDF + jspdf-autotable)
 *  - Clean print-ready HTML fallback for direct row-level printing
 */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDate, formatINR } from './calculations.js';
import { shortId } from './formatId.js';

export const INVOICE_COPIES = [
  'Original for Recipient',
  'Duplicate for Transporter',
  'Triplicate for Supplier',
];

const GST_STATE_CODES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
  '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
  '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '28': 'Andhra Pradesh',
  '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala',
  '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh (New)', '38': 'Ladakh',
};

const STATE_TO_CODE = Object.fromEntries(
  Object.entries(GST_STATE_CODES).map(([code, name]) => [name.toLowerCase(), code])
);

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const num = (v) => {
  if (v && typeof v === 'object' && v.$numberDecimal !== undefined) {
    const d = Number(v.$numberDecimal);
    return Number.isFinite(d) ? d : 0;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const pdfMoney = (v) =>
  `Rs. ${num(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigits(n) {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h && rem) return `${ONES[h]} Hundred ${twoDigits(rem)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigits(rem);
}

/** Converts numeric rupee value into Indian words (Crore / Lakh / Thousand / Paise). */
export function numberToIndianWords(amount) {
  const value = Math.max(0, num(amount));
  let rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);
  if (rupees === 0 && paise === 0) return 'Rupees Zero Only';

  const parts = [];
  const crore = Math.floor(rupees / 10000000);
  rupees %= 10000000;
  const lakh = Math.floor(rupees / 100000);
  rupees %= 100000;
  const thousand = Math.floor(rupees / 1000);
  rupees %= 1000;

  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rupees) parts.push(threeDigits(rupees));

  const rStr = parts.length ? `Rupees ${parts.join(' ')}` : '';
  const pStr = paise ? `${rStr ? ' and ' : 'Rupees '}${twoDigits(paise)} Paise` : '';
  return `${rStr}${pStr} Only`;
}

function resolveStateAndCode(stateName = '', gstin = '') {
  const cleanGstin = String(gstin || '').trim().toUpperCase();
  const gstCode = /^[0-9]{2}/.test(cleanGstin) ? cleanGstin.slice(0, 2) : '';
  const cleanState = String(stateName || '').trim();
  const code = gstCode || (cleanState ? STATE_TO_CODE[cleanState.toLowerCase()] || '' : '');
  const state = cleanState || (code ? GST_STATE_CODES[code] || '' : '');
  const label = state && code ? `${state} (${code})` : state || (code ? `Code ${code}` : '');
  return { state, code, label };
}

/** Groups invoice line items by HSN/SAC and GST rate for exact tax reconciliation. */
export function groupHsnSummary(items = []) {
  const map = new Map();
  for (const it of items) {
    const hsn = String(it.HSN || '').trim() || '—';
    const rate = num(it.gst_rate);
    const key = `${hsn}__${rate}`;
    if (!map.has(key)) {
      map.set(key, { hsn, gst_rate: rate, taxable: 0, cgst: 0, sgst: 0, igst: 0, total_tax: 0 });
    }
    const row = map.get(key);
    const cgst = num(it.cgst);
    const sgst = num(it.sgst);
    const igst = num(it.igst);
    row.taxable += num(it.taxable_amount);
    row.cgst += cgst;
    row.sgst += sgst;
    row.igst += igst;
    row.total_tax += cgst + sgst + igst;
  }
  return Array.from(map.values()).map((r) => ({
    ...r,
    taxable: Number(r.taxable.toFixed(2)),
    cgst: Number(r.cgst.toFixed(2)),
    sgst: Number(r.sgst.toFixed(2)),
    igst: Number(r.igst.toFixed(2)),
    total_tax: Number(r.total_tax.toFixed(2)),
  }));
}

/** Single source of truth used by Preview, A4 PDF, and Print. Zero hardcoded demo company/bank values. */
export function buildInvoiceMeta(
  inv,
  { customer = null, seller = null, branch = null, salesOrder = null, balance = null, copyLabel = INVOICE_COPIES[0] } = {}
) {
  const rawItems = Array.isArray(inv?.items_embedded) ? inv.items_embedded : [];
  const totalCgst = Number(num(inv?.CGST).toFixed(2));
  const totalSgst = Number(num(inv?.SGST).toFixed(2));
  const totalIgst = Number(num(inv?.IGST).toFixed(2));
  const totalTax = Number((totalCgst + totalSgst + totalIgst).toFixed(2));
  const isInterState = totalIgst > 0 && totalCgst === 0 && totalSgst === 0;

  const items = rawItems.map((it, idx) => {
    const qty = num(it.quantity);
    const rate = num(it.unit_price);
    const discount = num(it.discount || it.discount_amount || 0);
    const taxableAmt = num(it.taxable_amount);
    const gstRate = num(it.gst_rate);
    const taxAmt = Number((num(it.cgst) + num(it.sgst) + num(it.igst)).toFixed(2));
    return {
      index: idx + 1,
      product_id: it.product_id,
      product_name: it.product_name || shortId(it.product_id),
      hsn: String(it.HSN || '').trim() || '—',
      quantity: qty,
      unit: String(it.unit || '').trim() || '—',
      unit_price: rate,
      discount,
      taxable_amount: taxableAmt,
      gst_rate: gstRate,
      cgst: num(it.cgst),
      sgst: num(it.sgst),
      igst: num(it.igst),
      tax_amount: taxAmt,
      line_total: num(it.line_total),
    };
  });

  const totalQty = Number(items.reduce((s, it) => s + it.quantity, 0).toFixed(3));
  const totalDiscount = Number(items.reduce((s, it) => s + it.discount, 0).toFixed(2));
  const taxable = Number(num(inv?.taxable_amount).toFixed(2));
  const freightCharges = Number(num(inv?.freight_charges || 0).toFixed(2));
  const otherCharges = Number(num(inv?.other_charges || 0).toFixed(2));
  const grandTotal = Number(num(inv?.grand_total).toFixed(2));
  const exactTotal = taxable + totalTax + freightCharges + otherCharges;
  const roundOff = Number((grandTotal - exactTotal).toFixed(2));

  // Real Seller details from Tenant + Branch (Business Settings)
  const sellerName = String(seller?.business_name || seller?.company_name || '').trim();
  const sellerGstin = String(branch?.GSTIN || seller?.GSTIN || seller?.gstin || '').trim().toUpperCase();
  const sellerAddress = String(branch?.address || seller?.address || '').trim();
  const sellerPhone = String(seller?.phone || '').trim();
  const sellerWebsite = String(seller?.website || '').trim();
  const sellerLogo = seller?.logo_url || seller?.logo || '';
  const sellerStateInfo = resolveStateAndCode(seller?.state || '', sellerGstin);

  // Real Customer Billing & Shipping details
  const custName = customer?.customer_name || shortId(inv?.customer_id);
  const custCode = customer?.customer_code || '';
  const custGstin = String(customer?.GSTIN || customer?.gstin || '').trim().toUpperCase();
  const custPhone = String(customer?.phone || '').trim();
  const billingAddress = [customer?.address, customer?.city, customer?.state].filter(Boolean).join(', ');
  const custStateInfo = resolveStateAndCode(customer?.state || '', custGstin);

  const shipAddress = String(inv?.shipping_address || customer?.shipping_address || billingAddress || '').trim();
  const placeOfSupply = inv?.place_of_supply || custStateInfo.label || '—';

  // Optional Bank Details — strictly from Business Settings / tenant record; never invented
  const bank = {
    bankName: seller?.bank_name || '',
    accountHolder: seller?.account_holder_name || seller?.bank_account_holder || '',
    accountNumber: seller?.account_number || seller?.bank_account_number || '',
    ifsc: seller?.ifsc_code || seller?.bank_ifsc || '',
    branchName: seller?.bank_branch || seller?.branch_name || '',
    upiId: seller?.upi_id || '',
  };
  const hasBankDetails = Boolean(bank.bankName || bank.accountNumber || bank.ifsc || bank.upiId);

  const amountPaid = balance ? Number(num(balance.paid_amount).toFixed(2)) : null;
  const balanceDue = balance ? Number(num(balance.outstanding_balance).toFixed(2)) : null;

  const terms = Array.isArray(seller?.invoice_terms) && seller.invoice_terms.length > 0
    ? seller.invoice_terms
    : [
        'Goods once sold will not be taken back except under approved return policy.',
        'All disputes are subject to seller’s local jurisdiction only.',
        'Payment is due as per agreed credit terms.',
      ];

  return {
    copyLabel: INVOICE_COPIES.includes(copyLabel) ? copyLabel : INVOICE_COPIES[0],
    items,
    hsnRows: groupHsnSummary(rawItems),
    invNo: inv?.invoice_number || shortId(inv?.invoice_id),
    invDate: inv?.invoice_date ? formatDate(inv.invoice_date) : '—',
    dueDate: inv?.due_date ? formatDate(inv.due_date) : '',
    soNo: salesOrder?.order_number || (inv?.sales_order_id ? shortId(inv.sales_order_id) : ''),
    customerRef: inv?.customer_reference || salesOrder?.customer_reference || '',
    reverseCharge: inv?.reverse_charge ? 'Yes' : '',
    ewayBill: inv?.eway_bill_number || '',
    vehicleNumber: inv?.vehicle_number || '',
    transportDetails: inv?.transport_details || '',
    sellerName,
    sellerGstin,
    sellerAddress,
    sellerPhone,
    sellerWebsite,
    sellerLogo,
    sellerStateLabel: sellerStateInfo.label,
    custName,
    custCode,
    custGstin,
    custPhone,
    billingAddress,
    custStateLabel: custStateInfo.label,
    shipAddress,
    placeOfSupply,
    supplyType: isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)',
    isInterState,
    totalQty,
    totalDiscount,
    taxable,
    totalCgst,
    totalSgst,
    totalIgst,
    totalTax,
    freightCharges,
    otherCharges,
    roundOff,
    grandTotal,
    amountInWords: numberToIndianWords(grandTotal),
    bank,
    hasBankDetails,
    paymentTerms: inv?.payment_terms || customer?.payment_terms || '',
    amountPaid,
    balanceDue,
    terms,
    declaration: seller?.invoice_declaration || '',
  };
}

/**
 * Generates a genuine, multi-page A4 portrait GST Tax Invoice PDF using jsPDF + jspdf-autotable.
 * Preserves repeating headers, hairline forest-green styling, exact tax reconciliation, and page numbers.
 */
export function downloadInvoicePdf(inv, context = {}) {
  const m = buildInvoiceMeta(inv, context);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const marginX = 10;
  const contentW = pageW - marginX * 2; // 190
  const GREEN = [23, 66, 54]; // #174236
  const NAVY = [15, 30, 54]; // #0F1E36
  const MUTED = [100, 116, 139];
  const LIGHT_BG = [245, 248, 247];
  const BORDER = [203, 213, 209];

  // Top forest green accent strip
  doc.setFillColor(...GREEN);
  doc.rect(marginX, 10, contentW, 2.2, 'F');

  // Centered TAX INVOICE title band
  doc.setFillColor(...LIGHT_BG);
  doc.rect(marginX, 12.2, contentW, 12, 'F');
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.rect(marginX, 12.2, contentW, 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...GREEN);
  doc.text('TAX INVOICE', pageW / 2, 17.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(m.copyLabel.toUpperCase(), pageW / 2, 21.8, { align: 'center' });

  // Company Branding & Invoice Meta header box
  const hdrY = 24.2;
  const leftW = 116;
  const rightW = contentW - leftW;
  let yL = hdrY + 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  if (m.sellerName) {
    doc.text(m.sellerName, marginX + 3.5, yL);
    yL += 4.8;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  if (m.sellerAddress) {
    const lines = doc.splitTextToSize(m.sellerAddress, leftW - 7);
    doc.text(lines, marginX + 3.5, yL);
    yL += lines.length * 3.6;
  }
  const sellerLine1 = [
    m.sellerGstin ? `GSTIN: ${m.sellerGstin}` : '',
    m.sellerStateLabel ? `State: ${m.sellerStateLabel}` : '',
  ].filter(Boolean).join('   |   ');
  if (sellerLine1) {
    doc.setFont('helvetica', 'bold');
    doc.text(sellerLine1, marginX + 3.5, yL);
    yL += 3.8;
  }
  doc.setFont('helvetica', 'normal');
  const sellerLine2 = [
    m.sellerPhone ? `Ph: ${m.sellerPhone}` : '',
    m.sellerWebsite ? m.sellerWebsite : '',
  ].filter(Boolean).join('   |   ');
  if (sellerLine2) {
    doc.text(sellerLine2, marginX + 3.5, yL);
    yL += 3.8;
  }

  const rightX = marginX + leftW + 3.5;
  let yR = hdrY + 6;
  const rightPairs = [
    ['Invoice No.', m.invNo],
    ['Invoice Date', m.invDate],
    ...(m.dueDate ? [['Due Date', m.dueDate]] : []),
    ...(m.soNo ? [['Sales Order', m.soNo]] : []),
  ];
  doc.setFontSize(8);
  for (const [k, v] of rightPairs) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    doc.text(k, rightX, yR);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text(String(v), marginX + contentW - 3.5, yR, { align: 'right' });
    yR += 4.5;
  }

  const hdrH = Math.max(22, Math.max(yL, yR) - hdrY + 2);
  doc.setDrawColor(...BORDER);
  doc.rect(marginX, hdrY, contentW, hdrH);
  doc.line(marginX + leftW, hdrY, marginX + leftW, hdrY + hdrH);

  // Bill To / Ship To / Reference 3-column grid
  const infoY = hdrY + hdrH;
  const colW = contentW / 3;
  const renderBlock = (x, label, lines) => {
    let yy = infoY + 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...GREEN);
    doc.text(label.toUpperCase(), x + 3, yy);
    yy += 4.2;
    for (const ln of lines) {
      if (!ln) continue;
      doc.setFont('helvetica', ln.bold ? 'bold' : 'normal');
      doc.setFontSize(ln.size || 7.7);
      doc.setTextColor(...(ln.bold ? NAVY : [51, 65, 85]));
      const wrapped = doc.splitTextToSize(ln.text, colW - 6);
      doc.text(wrapped, x + 3, yy);
      yy += wrapped.length * 3.5;
    }
    return yy;
  };

  const end1 = renderBlock(marginX, 'Bill To', [
    { text: `${m.custName}${m.custCode ? ` (${m.custCode})` : ''}`, bold: true, size: 8.5 },
    m.billingAddress ? { text: m.billingAddress } : null,
    m.custGstin ? { text: `GSTIN: ${m.custGstin}`, bold: true } : null,
    m.custStateLabel ? { text: `State: ${m.custStateLabel}` } : null,
    m.custPhone ? { text: `Contact: ${m.custPhone}` } : null,
  ]);
  const end2 = renderBlock(marginX + colW, 'Ship To', [
    { text: m.shipAddress || m.billingAddress || '—' },
    m.custStateLabel ? { text: `State: ${m.custStateLabel}` } : null,
    { text: `Place of Supply: ${m.placeOfSupply}`, bold: true },
    m.transportDetails ? { text: `Transport: ${m.transportDetails}` } : null,
  ]);
  const end3 = renderBlock(marginX + colW * 2, 'Reference & Supply', [
    { text: `Supply: ${m.supplyType}`, bold: true },
    m.customerRef ? { text: `Cust. Ref: ${m.customerRef}` } : null,
    m.reverseCharge ? { text: `Reverse Charge: ${m.reverseCharge}` } : null,
    m.ewayBill ? { text: `E-Way Bill: ${m.ewayBill}` } : null,
    m.vehicleNumber ? { text: `Vehicle No.: ${m.vehicleNumber}` } : null,
  ]);

  const infoH = Math.max(20, Math.max(end1, end2, end3) - infoY + 2.5);
  doc.setDrawColor(...BORDER);
  doc.rect(marginX, infoY, contentW, infoH);
  doc.line(marginX + colW, infoY, marginX + colW, infoY + infoH);
  doc.line(marginX + colW * 2, infoY, marginX + colW * 2, infoY + infoH);

  // Itemized Product Table (11 columns — exact alignment, repeats header on multi-page)
  autoTable(doc, {
    startY: infoY + infoH,
    margin: { left: marginX, right: marginX, top: 12, bottom: 16 },
    showHead: 'everyPage',
    theme: 'grid',
    head: [[
      '#', 'Description of Goods', 'HSN/SAC', 'Qty', 'Unit', 'Rate', 'Disc.', 'Taxable', 'GST %', 'Tax Amt', 'Total',
    ]],
    body: m.items.map((it) => [
      String(it.index),
      it.product_name,
      it.hsn,
      String(it.quantity),
      it.unit,
      pdfMoney(it.unit_price),
      it.discount > 0 ? pdfMoney(it.discount) : '—',
      pdfMoney(it.taxable_amount),
      `${it.gst_rate}%`,
      pdfMoney(it.tax_amount),
      pdfMoney(it.line_total),
    ]),
    styles: {
      fontSize: 7.4,
      cellPadding: 2.2,
      lineColor: BORDER,
      lineWidth: 0.2,
      textColor: NAVY,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: GREEN,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.9,
      halign: 'center',
    },
    alternateRowStyles: { fillColor: [250, 252, 251] },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 44, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 16, halign: 'center' },
      3: { cellWidth: 11, halign: 'right' },
      4: { cellWidth: 11, halign: 'center' },
      5: { cellWidth: 17, halign: 'right' },
      6: { cellWidth: 13, halign: 'right' },
      7: { cellWidth: 19, halign: 'right' },
      8: { cellWidth: 12, halign: 'center' },
      9: { cellWidth: 18, halign: 'right' },
      10: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
    },
  });

  let curY = doc.lastAutoTable.finalY + 3;

  // HSN/SAC Tax Summary Table
  if (m.hsnRows.length > 0) {
    const hsnHead = m.isInterState
      ? [['HSN / SAC', 'Taxable Value', 'IGST %', 'IGST Amount', 'Total Tax']]
      : [['HSN / SAC', 'Taxable Value', 'CGST %', 'CGST Amt', 'SGST %', 'SGST Amt', 'Total Tax']];
    const hsnBody = m.hsnRows.map((r) =>
      m.isInterState
        ? [r.hsn, pdfMoney(r.taxable), `${r.gst_rate}%`, pdfMoney(r.igst), pdfMoney(r.total_tax)]
        : [r.hsn, pdfMoney(r.taxable), `${r.gst_rate / 2}%`, pdfMoney(r.cgst), `${r.gst_rate / 2}%`, pdfMoney(r.sgst), pdfMoney(r.total_tax)]
    );

    autoTable(doc, {
      startY: curY,
      margin: { left: marginX, right: marginX, bottom: 16 },
      theme: 'grid',
      head: hsnHead,
      body: hsnBody,
      styles: { fontSize: 7.2, cellPadding: 2, lineColor: BORDER, lineWidth: 0.2, textColor: NAVY },
      headStyles: { fillColor: [238, 244, 241], textColor: GREEN, fontStyle: 'bold', fontSize: 6.8, halign: 'center' },
      columnStyles: m.isInterState
        ? { 0: { halign: 'left' }, 1: { halign: 'right' }, 2: { halign: 'center' }, 3: { halign: 'right' }, 4: { halign: 'right', fontStyle: 'bold' } }
        : { 0: { halign: 'left' }, 1: { halign: 'right' }, 2: { halign: 'center' }, 3: { halign: 'right' }, 4: { halign: 'center' }, 5: { halign: 'right' }, 6: { halign: 'right', fontStyle: 'bold' } },
    });
    curY = doc.lastAutoTable.finalY + 3.5;
  }

  // Ensure enough space for Financial Summary + Bank + Signature; otherwise move cleanly to next page
  if (curY + 82 > pageH - 12) {
    doc.addPage();
    curY = 14;
  }

  // Left: Words + Bank + Payment Info | Right: Financial Summary
  const sumLeftW = 108;
  const sumRightW = contentW - sumLeftW;
  const sumRightX = marginX + sumLeftW;

  const summaryRows = [
    ['Total Quantity', `${m.totalQty}`],
    ['Taxable Subtotal', pdfMoney(m.taxable)],
    ...(m.totalDiscount > 0 ? [['Total Discount', `- ${pdfMoney(m.totalDiscount)}`]] : []),
    ...(!m.isInterState ? [['CGST', pdfMoney(m.totalCgst)], ['SGST', pdfMoney(m.totalSgst)]] : [['IGST', pdfMoney(m.totalIgst)]]),
    ['Total Tax Amount', pdfMoney(m.totalTax)],
    ...(m.freightCharges > 0 ? [['Freight Charges', pdfMoney(m.freightCharges)]] : []),
    ...(m.otherCharges > 0 ? [['Other Charges', pdfMoney(m.otherCharges)]] : []),
    ...(Math.abs(m.roundOff) > 0 ? [['Round Off', pdfMoney(m.roundOff)]] : []),
  ];

  let ry = curY + 4.5;
  doc.setFontSize(7.8);
  for (const [label, val] of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    doc.text(label, sumRightX + 3, ry);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text(val, marginX + contentW - 3, ry, { align: 'right' });
    ry += 4.6;
  }

  // Grand total bar
  doc.setFillColor(...GREEN);
  doc.rect(sumRightX, ry - 1.5, sumRightW, 8.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Grand Total', sumRightX + 3, ry + 4.2);
  doc.text(pdfMoney(m.grandTotal), marginX + contentW - 3, ry + 4.2, { align: 'right' });
  const rightEnd = ry + 7;

  // Left block: Amount in Words + Payment/Bank Details
  let ly = curY + 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...GREEN);
  doc.text('AMOUNT CHARGEABLE (IN WORDS)', marginX + 3, ly);
  ly += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  const wordLines = doc.splitTextToSize(m.amountInWords, sumLeftW - 6);
  doc.text(wordLines, marginX + 3, ly);
  ly += wordLines.length * 3.8 + 2.5;

  if (m.hasBankDetails || m.paymentTerms || m.amountPaid !== null) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...GREEN);
    doc.text('PAYMENT & BANK DETAILS', marginX + 3, ly);
    ly += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(51, 65, 85);
    const bankLines = [
      m.bank.bankName ? `Bank: ${m.bank.bankName}` : '',
      m.bank.accountHolder ? `A/c Holder: ${m.bank.accountHolder}` : '',
      m.bank.accountNumber ? `A/c No.: ${m.bank.accountNumber}` : '',
      m.bank.ifsc ? `IFSC: ${m.bank.ifsc}${m.bank.branchName ? `  |  Branch: ${m.bank.branchName}` : ''}` : '',
      m.bank.upiId ? `UPI ID: ${m.bank.upiId}` : '',
      m.paymentTerms ? `Payment Terms: ${m.paymentTerms}` : '',
      m.amountPaid !== null ? `Amount Paid: ${pdfMoney(m.amountPaid)}   |   Balance Due: ${pdfMoney(m.balanceDue ?? 0)}` : '',
    ].filter(Boolean);
    for (const b of bankLines) {
      doc.text(b, marginX + 3, ly);
      ly += 3.6;
    }
  }

  const midH = Math.max(rightEnd - curY, ly - curY + 2);
  doc.setDrawColor(...BORDER);
  doc.rect(marginX, curY, contentW, midH);
  doc.line(sumRightX, curY, sumRightX, curY + midH);
  curY += midH;

  // Footer: Terms & Declaration (Left) + Customer & Authorised Signatory (Right)
  const footH = 34;
  doc.setDrawColor(...BORDER);
  doc.rect(marginX, curY, contentW, footH);
  doc.line(sumRightX, curY, sumRightX, curY + footH);

  let fy = curY + 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...GREEN);
  doc.text('TERMS & CONDITIONS', marginX + 3, fy);
  fy += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  m.terms.slice(0, 4).forEach((t, idx) => {
    const tLines = doc.splitTextToSize(`${idx + 1}. ${t}`, sumLeftW - 6);
    doc.text(tLines, marginX + 3, fy);
    fy += tLines.length * 3.2;
  });
  if (m.declaration) {
    fy += 1;
    doc.setFont('helvetica', 'italic');
    const dLines = doc.splitTextToSize(m.declaration, sumLeftW - 6);
    doc.text(dLines, marginX + 3, fy);
  }

  // Signature area
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...NAVY);
  if (m.sellerName) {
    doc.text(`For ${m.sellerName}`, marginX + contentW - 3, curY + 5, { align: 'right' });
  }
  doc.setDrawColor(148, 163, 160);
  doc.line(sumRightX + 4, curY + 25, sumRightX + 36, curY + 25);
  doc.line(marginX + contentW - 39, curY + 25, marginX + contentW - 3, curY + 25);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text('Customer Signature', sumRightX + 20, curY + 29, { align: 'center' });
  doc.text('Authorised Signatory', marginX + contentW - 21, curY + 29, { align: 'center' });

  // Page footer on every page
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    const leftFoot = m.sellerName ? `${m.sellerName}  ·  Tax Invoice ${m.invNo}` : `Tax Invoice ${m.invNo}`;
    doc.text(leftFoot, marginX, pageH - 6);
    doc.text('Computer-generated GST Tax Invoice', pageW / 2, pageH - 6, { align: 'center' });
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 6, { align: 'right' });
  }

  const fileName = `${(m.invNo || 'invoice').replace(/[^\w-]+/g, '_')}.pdf`;
  doc.save(fileName);
}

/** Direct row-level A4 print fallback using a hidden iframe. */
export function printInvoice(inv, context = {}) {
  const m = buildInvoiceMeta(inv, context);
  const itemRows = m.items
    .map(
      (it) => `<tr>
        <td class="ctr">${it.index}</td>
        <td><strong>${esc(it.product_name)}</strong></td>
        <td class="ctr mono">${esc(it.hsn)}</td>
        <td class="num">${esc(it.quantity)}</td>
        <td class="ctr">${esc(it.unit)}</td>
        <td class="num">${esc(formatINR(it.unit_price))}</td>
        <td class="num">${it.discount > 0 ? esc(formatINR(it.discount)) : '—'}</td>
        <td class="num">${esc(formatINR(it.taxable_amount))}</td>
        <td class="ctr">${it.gst_rate}%</td>
        <td class="num">${esc(formatINR(it.tax_amount))}</td>
        <td class="num strong">${esc(formatINR(it.line_total))}</td>
      </tr>`
    )
    .join('');

  const hsnRows = m.hsnRows
    .map((r) =>
      m.isInterState
        ? `<tr><td class="mono">${esc(r.hsn)}</td><td class="num">${esc(formatINR(r.taxable))}</td><td class="ctr">${r.gst_rate}%</td><td class="num">${esc(formatINR(r.igst))}</td><td class="num strong">${esc(formatINR(r.total_tax))}</td></tr>`
        : `<tr><td class="mono">${esc(r.hsn)}</td><td class="num">${esc(formatINR(r.taxable))}</td><td class="ctr">${r.gst_rate / 2}%</td><td class="num">${esc(formatINR(r.cgst))}</td><td class="ctr">${r.gst_rate / 2}%</td><td class="num">${esc(formatINR(r.sgst))}</td><td class="num strong">${esc(formatINR(r.total_tax))}</td></tr>`
    )
    .join('');

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><title>Tax Invoice ${esc(m.invNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color:#0f1e36; margin:0; font-size:11px; line-height:1.38; }
    .sheet { border:1px solid #cbd5d1; }
    .accent { height:4px; background:#174236; }
    .title { text-align:center; padding:8px; background:#f5f8f7; border-bottom:1px solid #cbd5d1; }
    .title b { font-size:14px; letter-spacing:.16em; color:#174236; }
    .title div { font-size:9px; color:#64748b; text-transform:uppercase; letter-spacing:.08em; margin-top:2px; }
    .hdr { display:flex; justify-content:space-between; gap:16px; padding:12px 14px; border-bottom:1px solid #cbd5d1; }
    .grid3 { display:grid; grid-template-columns:1fr 1fr 1fr; border-bottom:1px solid #cbd5d1; }
    .grid3 > div { padding:9px 12px; border-right:1px solid #cbd5d1; font-size:10.5px; }
    .grid3 > div:last-child { border-right:0; }
    .lbl { font-size:9px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#174236; margin-bottom:4px; }
    table { width:100%; border-collapse:collapse; }
    thead { display:table-header-group; }
    th { background:#174236; color:#fff; font-size:9.5px; padding:6px 5px; border-right:1px solid rgba(255,255,255,.15); text-transform:uppercase; }
    td { padding:6px 5px; border-bottom:1px solid #e2e8e5; border-right:1px solid #edf2f0; font-size:10.2px; }
    th:last-child, td:last-child { border-right:0; }
    .ctr { text-align:center; } .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; } .mono { font-family:ui-monospace, monospace; } .strong { font-weight:700; }
    .hsn th { background:#eef4f1; color:#174236; border-bottom:1px solid #cbd5d1; border-right:1px solid #d4dfda; }
    .bot { display:grid; grid-template-columns:1.25fr 1fr; border-top:1px solid #cbd5d1; }
    .bot > div { padding:10px 12px; }
    .bot > div:first-child { border-right:1px solid #cbd5d1; }
    .trow { display:flex; justify-content:space-between; padding:3px 0; font-size:10.5px; }
    .grand { display:flex; justify-content:space-between; background:#174236; color:#fff; padding:7px 10px; font-size:12.5px; font-weight:800; margin-top:6px; }
    .sigs { display:flex; justify-content:space-between; gap:16px; margin-top:26px; font-size:9.5px; color:#64748b; }
    .sigline { border-top:1px solid #94a3a0; padding-top:3px; width:45%; text-align:center; }
  </style></head><body><div class="sheet">
    <div class="accent"></div>
    <div class="title"><b>TAX INVOICE</b><div>${esc(m.copyLabel)}</div></div>
    <div class="hdr">
      <div>${m.sellerName ? `<div style="font-size:16px;font-weight:800;">${esc(m.sellerName)}</div>` : ''}
        ${m.sellerAddress ? `<div>${esc(m.sellerAddress)}</div>` : ''}
        ${m.sellerGstin ? `<div><strong>GSTIN:</strong> ${esc(m.sellerGstin)}${m.sellerStateLabel ? ` | State: ${esc(m.sellerStateLabel)}` : ''}</div>` : ''}
        ${[m.sellerPhone && `Ph: ${m.sellerPhone}`, m.sellerWebsite].filter(Boolean).length ? `<div>${esc([m.sellerPhone && `Ph: ${m.sellerPhone}`, m.sellerWebsite].filter(Boolean).join(' | '))}</div>` : ''}
      </div>
      <div style="text-align:right;min-width:170px;">
        <div><span style="color:#64748b;">Invoice No.:</span> <strong class="mono">${esc(m.invNo)}</strong></div>
        <div><span style="color:#64748b;">Date:</span> <strong>${esc(m.invDate)}</strong></div>
        ${m.dueDate ? `<div><span style="color:#64748b;">Due Date:</span> <strong>${esc(m.dueDate)}</strong></div>` : ''}
        ${m.soNo ? `<div><span style="color:#64748b;">Sales Order:</span> <strong class="mono">${esc(m.soNo)}</strong></div>` : ''}
      </div>
    </div>
    <div class="grid3">
      <div><div class="lbl">Bill To</div><strong>${esc(m.custName)}${m.custCode ? ` (${esc(m.custCode)})` : ''}</strong>${m.billingAddress ? `<div>${esc(m.billingAddress)}</div>` : ''}${m.custGstin ? `<div><strong>GSTIN:</strong> ${esc(m.custGstin)}</div>` : ''}${m.custStateLabel ? `<div>State: ${esc(m.custStateLabel)}</div>` : ''}${m.custPhone ? `<div>Ph: ${esc(m.custPhone)}</div>` : ''}</div>
      <div><div class="lbl">Ship To</div><div>${esc(m.shipAddress || m.billingAddress || '—')}</div>${m.custStateLabel ? `<div>State: ${esc(m.custStateLabel)}</div>` : ''}<div><strong>Place of Supply:</strong> ${esc(m.placeOfSupply)}</div>${m.transportDetails ? `<div>Transport: ${esc(m.transportDetails)}</div>` : ''}</div>
      <div><div class="lbl">Reference &amp; Supply</div><div><strong>Supply:</strong> ${esc(m.supplyType)}</div>${m.customerRef ? `<div>Cust. Ref: ${esc(m.customerRef)}</div>` : ''}${m.reverseCharge ? `<div>Reverse Charge: ${esc(m.reverseCharge)}</div>` : ''}${m.ewayBill ? `<div>E-Way Bill: ${esc(m.ewayBill)}</div>` : ''}${m.vehicleNumber ? `<div>Vehicle: ${esc(m.vehicleNumber)}</div>` : ''}</div>
    </div>
    <table><thead><tr><th>#</th><th style="text-align:left;">Description of Goods</th><th>HSN/SAC</th><th>Qty</th><th>Unit</th><th>Rate</th><th>Disc.</th><th>Taxable</th><th>GST %</th><th>Tax Amt</th><th>Total</th></tr></thead><tbody>${itemRows}</tbody></table>
    ${m.hsnRows.length ? `<table class="hsn" style="border-top:1px solid #cbd5d1;"><thead><tr><th style="text-align:left;">HSN / SAC</th><th>Taxable Value</th>${m.isInterState ? '<th>IGST %</th><th>IGST Amt</th>' : '<th>CGST %</th><th>CGST Amt</th><th>SGST %</th><th>SGST Amt</th>'}<th>Total Tax</th></tr></thead><tbody>${hsnRows}</tbody></table>` : ''}
    <div class="bot">
      <div>
        <div class="lbl">Amount Chargeable (in Words)</div>
        <div style="font-weight:700;margin-bottom:8px;">${esc(m.amountInWords)}</div>
        ${(m.hasBankDetails || m.paymentTerms || m.amountPaid !== null) ? `<div class="lbl">Payment &amp; Bank Details</div>
          ${m.bank.bankName ? `<div>Bank: ${esc(m.bank.bankName)}</div>` : ''}
          ${m.bank.accountHolder ? `<div>A/c Holder: ${esc(m.bank.accountHolder)}</div>` : ''}
          ${m.bank.accountNumber ? `<div>A/c No.: ${esc(m.bank.accountNumber)}</div>` : ''}
          ${m.bank.ifsc ? `<div>IFSC: ${esc(m.bank.ifsc)}${m.bank.branchName ? ` | Branch: ${esc(m.bank.branchName)}` : ''}</div>` : ''}
          ${m.bank.upiId ? `<div>UPI: ${esc(m.bank.upiId)}</div>` : ''}
          ${m.paymentTerms ? `<div>Terms: ${esc(m.paymentTerms)}</div>` : ''}
          ${m.amountPaid !== null ? `<div>Paid: ${esc(formatINR(m.amountPaid))} | Balance: ${esc(formatINR(m.balanceDue ?? 0))}</div>` : ''}` : ''}
        <div class="lbl" style="margin-top:8px;">Terms &amp; Conditions</div>
        ${m.terms.map((t, i) => `<div>${i + 1}. ${esc(t)}</div>`).join('')}
      </div>
      <div>
        <div class="trow"><span>Total Quantity</span><strong>${m.totalQty}</strong></div>
        <div class="trow"><span>Taxable Subtotal</span><strong>${esc(formatINR(m.taxable))}</strong></div>
        ${m.totalDiscount > 0 ? `<div class="trow"><span>Total Discount</span><span>- ${esc(formatINR(m.totalDiscount))}</span></div>` : ''}
        ${!m.isInterState ? `<div class="trow"><span>CGST</span><span>${esc(formatINR(m.totalCgst))}</span></div><div class="trow"><span>SGST</span><span>${esc(formatINR(m.totalSgst))}</span></div>` : `<div class="trow"><span>IGST</span><span>${esc(formatINR(m.totalIgst))}</span></div>`}
        <div class="trow"><span>Total Tax</span><strong>${esc(formatINR(m.totalTax))}</strong></div>
        ${Math.abs(m.roundOff) > 0 ? `<div class="trow"><span>Round Off</span><span>${esc(formatINR(m.roundOff))}</span></div>` : ''}
        <div class="grand"><span>Grand Total</span><span>${esc(formatINR(m.grandTotal))}</span></div>
        ${m.sellerName ? `<div style="text-align:right;font-weight:700;margin-top:12px;">For ${esc(m.sellerName)}</div>` : ''}
        <div class="sigs"><div class="sigline">Customer Signature</div><div class="sigline">Authorised Signatory</div></div>
      </div>
    </div>
  </div></body></html>`;

  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.onload = () => {
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => iframe.parentNode?.removeChild(iframe), 1000);
      }
    }, 150);
  };
}
