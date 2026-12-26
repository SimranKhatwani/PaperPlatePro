// Real client-side Indian GST Tax Invoice PDF generator using jsPDF + jspdf-autotable
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { buildHsnTaxSummary, formatDate, getStateCode, numberToIndianWords, round2 } from './calculations.js';

function pdfMoney(val) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(val || 0));
}

// Draws a crisp minimal geometric brand emblem for Shree Balaji Paper Products on a canvas
function renderLogoDataUrl() {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Deep navy rounded square badge
    ctx.fillStyle = '#0F1E36';
    ctx.beginPath();
    ctx.roundRect(4, 4, 120, 120, 20);
    ctx.fill();

    // Stacked paper plate concentric arcs in white & muted green
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(64, 54, 34, 14, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#6FB59F';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(64, 68, 34, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(64, 82, 28, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();

    // Small crisp monogram bar
    ctx.fillStyle = '#6FB59F';
    ctx.fillRect(48, 50, 32, 8);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export function buildInvoicePdfDoc(invoice, business, settings, customer) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const margin = 12;
  const contentW = pageWidth - margin * 2; // 186mm

  const isCancelled = invoice.status === 'Cancelled';
  const isInterState = Boolean(invoice.isInterState);
  const items = invoice.items || [];
  const hsnSummary = buildHsnTaxSummary(items, isInterState);
  const paidAmount = round2(invoice.paidAmount || 0);
  const balanceDue = round2(Math.max(0, Number(invoice.grandTotal || 0) - paidAmount));

  // Outer header top bar
  doc.setFillColor(15, 30, 54);
  doc.rect(margin, margin, contentW, 2.2, 'F');

  // Tax invoice title line
  let y = margin + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(47, 111, 94);
  doc.text('TAX INVOICE', margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('ORIGINAL FOR RECIPIENT', pageWidth - margin, y, { align: 'right' });

  y += 4;
  // Company logo + details (Left)
  const logoUrl = renderLogoDataUrl();
  if (logoUrl) {
    doc.addImage(logoUrl, 'PNG', margin, y, 14, 14);
  }
  const textX = logoUrl ? margin + 17.5 : margin;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 30, 54);
  doc.text(business?.name || 'Shree Balaji Paper Products', textX, y + 4.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const addrLines = doc.splitTextToSize(
    `${business?.address || ''}, ${business?.city || 'Jaipur'}, ${business?.state || 'Rajasthan'} - ${business?.pincode || '302013'}`,
    95
  );
  doc.text(addrLines, textX, y + 9.2);
  let leftEndY = y + 9.2 + addrLines.length * 3.6;

  doc.setFontSize(7.8);
  doc.text(`Phone: ${business?.phone || ''}  |  Email: ${business?.email || ''}`, textX, leftEndY);
  leftEndY += 3.8;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 30, 54);
  doc.text(
    `GSTIN: ${business?.gstin || ''}  |  PAN: ${business?.pan || ''}  |  State: ${business?.state || 'Rajasthan'} (${getStateCode(business?.state)})`,
    textX,
    leftEndY
  );
  leftEndY += 4;

  // Invoice meta box (Right)
  const metaX = pageWidth - margin - 66;
  const metaW = 66;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.setFillColor(248, 250, 252);
  doc.rect(metaX, y - 0.5, metaW, 25, 'FD');

  const metaRows = [
    ['Invoice No.', invoice.number || ''],
    ['Invoice Date', formatDate(invoice.date)],
    ['Due Date', formatDate(invoice.dueDate || invoice.date)],
    ['Place of Supply', `${invoice.customerState || 'Rajasthan'} (${getStateCode(invoice.customerState)})`],
    ['Reverse Charge', invoice.reverseCharge ? 'Yes' : 'No'],
  ];
  let my = y + 4;
  metaRows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, metaX + 3, my);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 30, 54);
    doc.text(String(val), metaX + metaW - 3, my, { align: 'right' });
    my += 4.6;
  });

  y = Math.max(leftEndY + 3, y + 28);

  // Horizontal divider
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  y += 3.5;

  // Bill To & Ship To side-by-side boxes
  const halfW = (contentW - 4) / 2;
  const billToAddr = invoice.billingAddress || customer?.billingAddress || '';
  const shipToAddr = invoice.shippingAddress || customer?.shippingAddress || billToAddr;
  const custName = invoice.customerName || customer?.name || 'Customer';
  const custGstin = invoice.customerGstin || customer?.gstin || 'Unregistered';
  const custState = invoice.customerState || customer?.state || 'Rajasthan';
  const custPhone = customer?.phone || invoice.customerPhone || '';

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(47, 111, 94);
  doc.text('BILL TO', margin, y + 2);
  doc.text('SHIP TO', margin + halfW + 4, y + 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 30, 54);
  doc.text(custName, margin, y + 6.5);
  doc.text(custName, margin + halfW + 4, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  const billLines = doc.splitTextToSize(billToAddr, halfW - 2);
  const shipLines = doc.splitTextToSize(shipToAddr, halfW - 2);
  doc.text(billLines, margin, y + 10.6);
  doc.text(shipLines, margin + halfW + 4, y + 10.6);

  const addrBottom = Math.max(billLines.length, shipLines.length) * 3.6 + y + 11.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 30, 54);
  doc.text(`GSTIN: ${custGstin}`, margin, addrBottom);
  doc.text(`State: ${custState} (${getStateCode(custState)})`, margin + halfW + 4, addrBottom);

  let afterPartyY = addrBottom + 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  if (custPhone) {
    doc.text(`Phone: ${custPhone}`, margin, afterPartyY);
  }
  if (invoice.orderRef) {
    doc.text(`Order Ref: ${invoice.orderRef}`, margin + halfW + 4, afterPartyY);
  }
  if (custPhone || invoice.orderRef) afterPartyY += 3;

  y = afterPartyY + 2;

  // Main Items Table (multi-page capable via autoTable)
  const itemHeaders = isInterState
    ? [['#', 'Item Description', 'HSN', 'Qty', 'Unit', 'Rate', 'Disc%', 'Taxable', 'IGST', 'Amount']]
    : [['#', 'Item Description', 'HSN', 'Qty', 'Unit', 'Rate', 'Disc%', 'Taxable', 'CGST', 'SGST', 'Amount']];

  const itemBody = items.map((it, idx) => {
    const desc = it.spec ? `${it.productName}\n${it.spec}` : it.productName;
    if (isInterState) {
      return [
        String(idx + 1),
        desc,
        it.hsn || '4823',
        String(it.qty),
        it.unit || 'Pkt',
        pdfMoney(it.rate),
        `${Number(it.discountPct || 0).toFixed(1)}%`,
        pdfMoney(it.taxableValue),
        `${pdfMoney(it.igstAmount)}\n(${it.igstRate}%)`,
        pdfMoney(it.lineTotal),
      ];
    }
    return [
      String(idx + 1),
      desc,
      it.hsn || '4823',
      String(it.qty),
      it.unit || 'Pkt',
      pdfMoney(it.rate),
      `${Number(it.discountPct || 0).toFixed(1)}%`,
      pdfMoney(it.taxableValue),
      `${pdfMoney(it.cgstAmount)}\n(${it.cgstRate}%)`,
      `${pdfMoney(it.sgstAmount)}\n(${it.sgstRate}%)`,
      pdfMoney(it.lineTotal),
    ];
  });

  const colStyles = isInterState
    ? {
        0: { cellWidth: 7, halign: 'center' },
        1: { cellWidth: 53 },
        2: { cellWidth: 14, halign: 'center' },
        3: { cellWidth: 12, halign: 'right' },
        4: { cellWidth: 11, halign: 'center' },
        5: { cellWidth: 18, halign: 'right' },
        6: { cellWidth: 12, halign: 'right' },
        7: { cellWidth: 20, halign: 'right' },
        8: { cellWidth: 19, halign: 'right' },
        9: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
      }
    : {
        0: { cellWidth: 7, halign: 'center' },
        1: { cellWidth: 44 },
        2: { cellWidth: 13, halign: 'center' },
        3: { cellWidth: 11, halign: 'right' },
        4: { cellWidth: 10, halign: 'center' },
        5: { cellWidth: 16, halign: 'right' },
        6: { cellWidth: 11, halign: 'right' },
        7: { cellWidth: 19, halign: 'right' },
        8: { cellWidth: 18, halign: 'right' },
        9: { cellWidth: 18, halign: 'right' },
        10: { cellWidth: 19, halign: 'right', fontStyle: 'bold' },
      };

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: itemHeaders,
    body: itemBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 2.4, right: 1.8, bottom: 2.4, left: 1.8 },
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 30, 54],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
      halign: 'center',
    },
    columnStyles: colStyles,
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  y = (doc.lastAutoTable?.finalY || y + 20) + 5;

  // Ensure enough space for totals + HSN table + footer, else add page
  if (y > pageHeight - 95) {
    doc.addPage();
    y = margin + 4;
  }

  // Totals Box (Right) & Amount in Words (Left)
  const totalsW = 72;
  const totalsX = pageWidth - margin - totalsW;
  const wordsW = contentW - totalsW - 6;

  // Amount in words box
  doc.setFillColor(242, 247, 245);
  doc.setDrawColor(213, 228, 222);
  doc.setLineWidth(0.25);
  doc.rect(margin, y, wordsW, 24, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(47, 111, 94);
  doc.text('AMOUNT CHARGEABLE (IN WORDS)', margin + 3.5, y + 5.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 30, 54);
  const wordLines = doc.splitTextToSize(numberToIndianWords(invoice.grandTotal), wordsW - 7);
  doc.text(wordLines, margin + 3.5, y + 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Pricing Mode: ${invoice.taxInclusive ? 'GST Inclusive' : 'GST Exclusive'}  |  Supply Type: ${isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}`,
    margin + 3.5,
    y + 20.5
  );

  // Financial Totals summary table
  const summaryRows = [
    ['Sub Total (Gross)', `INR ${pdfMoney(invoice.subTotal)}`],
    ['Discount', `- INR ${pdfMoney(invoice.totalDiscount)}`],
    ['Taxable Value', `INR ${pdfMoney(invoice.taxableTotal)}`],
  ];
  if (isInterState) {
    summaryRows.push(['IGST', `INR ${pdfMoney(invoice.igstTotal)}`]);
  } else {
    summaryRows.push(['CGST', `INR ${pdfMoney(invoice.cgstTotal)}`]);
    summaryRows.push(['SGST', `INR ${pdfMoney(invoice.sgstTotal)}`]);
  }
  summaryRows.push(['Round Off', `${Number(invoice.roundOff || 0) >= 0 ? '+' : ''} INR ${pdfMoney(invoice.roundOff)}`]);

  let ty = y + 3;
  summaryRows.forEach(([lbl, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(lbl, totalsX + 2, ty);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 30, 54);
    doc.text(val, pageWidth - margin - 2, ty, { align: 'right' });
    ty += 4.3;
  });

  // Grand total strip
  ty += 1;
  doc.setFillColor(15, 30, 54);
  doc.rect(totalsX, ty - 3.6, totalsW, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('Grand Total', totalsX + 3, ty + 1.6);
  doc.text(`INR ${pdfMoney(invoice.grandTotal)}`, pageWidth - margin - 3, ty + 1.6, { align: 'right' });
  ty += 8.2;

  // Paid & Balance Due
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(47, 111, 94);
  doc.text('Amount Paid', totalsX + 2, ty);
  doc.text(`INR ${pdfMoney(paidAmount)}`, pageWidth - margin - 2, ty, { align: 'right' });
  ty += 4.6;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(balanceDue > 0 ? 180 : 47, balanceDue > 0 ? 83 : 111, balanceDue > 0 ? 9 : 94);
  doc.text('Balance Due', totalsX + 2, ty);
  doc.text(`INR ${pdfMoney(balanceDue)}`, pageWidth - margin - 2, ty, { align: 'right' });

  y = Math.max(y + 30, ty + 5);

  // HSN / SAC Tax Summary Breakdown Table
  if (hsnSummary.length > 0) {
    if (y > pageHeight - 70) {
      doc.addPage();
      y = margin + 4;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 30, 54);
    doc.text('HSN / SAC Tax Summary', margin, y);
    y += 2;

    const hsnHead = isInterState
      ? [['HSN / SAC', 'Taxable Value', 'IGST Rate', 'IGST Amount', 'Total Tax Amount']]
      : [['HSN / SAC', 'Taxable Value', 'CGST Rate', 'CGST Amt', 'SGST Rate', 'SGST Amt', 'Total Tax Amt']];

    const hsnBody = hsnSummary.map((r) =>
      isInterState
        ? [r.hsn, pdfMoney(r.taxableValue), `${r.igstRate}%`, pdfMoney(r.igstAmount), pdfMoney(r.totalTax)]
        : [r.hsn, pdfMoney(r.taxableValue), `${r.cgstRate}%`, pdfMoney(r.cgstAmount), `${r.sgstRate}%`, pdfMoney(r.sgstAmount), pdfMoney(r.totalTax)]
    );

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: hsnHead,
      body: hsnBody,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: 1.8,
        textColor: [51, 65, 85],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        halign: 'right',
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 30, 54],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        0: { halign: 'center' },
      },
    });
    y = (doc.lastAutoTable?.finalY || y + 12) + 6;
  }

  if (y > pageHeight - 50) {
    doc.addPage();
    y = margin + 4;
  }

  // Bank Details, Terms & Signatory
  const boxH = 34;
  const bankW = 62;
  const termsW = 68;
  const signW = contentW - bankW - termsW;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.rect(margin, y, bankW, boxH);
  doc.rect(margin + bankW, y, termsW, boxH);
  doc.rect(margin + bankW + termsW, y, signW, boxH);

  // Bank Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(47, 111, 94);
  doc.text('BANK DETAILS FOR PAYMENT', margin + 3, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(30, 41, 59);
  doc.text(`Bank: ${settings?.bankName || business?.bankName || 'HDFC Bank Ltd.'}`, margin + 3, y + 10.5);
  doc.text(`A/C No: ${settings?.accountNo || business?.accountNo || '50200074819204'}`, margin + 3, y + 15);
  doc.text(`IFSC: ${settings?.ifsc || business?.ifsc || 'HDFC0000184'}`, margin + 3, y + 19.5);
  doc.text(`Branch: ${settings?.branch || business?.branch || 'MI Road, Jaipur'}`, margin + 3, y + 24);
  doc.text(`UPI ID: ${settings?.upiId || 'shreebalajipaper@hdfcbank'}`, margin + 3, y + 28.5);

  // Terms
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(47, 111, 94);
  doc.text('TERMS & CONDITIONS', margin + bankW + 3, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(71, 85, 105);
  const termsText =
    settings?.terms ||
    '1. Goods once sold will not be taken back without prior approval.\n2. Subject to Jaipur jurisdiction only.\n3. Interest @ 18% p.a. will be charged on delayed payments.\n4. Please verify quantity and quality upon delivery.';
  const termLines = doc.splitTextToSize(termsText, termsW - 6);
  doc.text(termLines, margin + bankW + 3, y + 10);

  // Authorized Signatory
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 30, 54);
  doc.text(`For ${business?.name || 'Shree Balaji Paper Products'}`, margin + bankW + termsW + signW / 2, y + 5.5, {
    align: 'center',
    maxWidth: signW - 4,
  });
  doc.setDrawColor(148, 163, 184);
  doc.line(margin + bankW + termsW + 8, y + 24, margin + contentW - 8, y + 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(settings?.signatoryLabel || 'Authorized Signatory', margin + bankW + termsW + signW / 2, y + 28.5, {
    align: 'center',
  });

  // Footer & Page Numbers + Cancelled watermark on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    if (isCancelled) {
      doc.saveGraphicsState();
      doc.setTextColor(220, 38, 38);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(46);
      doc.text('CANCELLED', pageWidth / 2, pageHeight / 2, {
        align: 'center',
        angle: 35,
      });
      doc.restoreGraphicsState();
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `This is a computer-generated Tax Invoice.  |  ${business?.name || 'Shree Balaji Paper Products'}`,
      margin,
      pageHeight - 6.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 6.5, { align: 'right' });
  }

  return doc;
}

export function downloadInvoicePdf(invoice, business, settings, customer) {
  const doc = buildInvoicePdfDoc(invoice, business, settings, customer);
  const safeName = String(invoice.number || 'invoice').replace(/[^a-zA-Z0-9-_]/g, '_');
  doc.save(`Tax_Invoice_${safeName}.pdf`);
  return true;
}

export async function shareInvoicePdf(invoice, business, settings, customer) {
  const doc = buildInvoicePdfDoc(invoice, business, settings, customer);
  const safeName = String(invoice.number || 'invoice').replace(/[^a-zA-Z0-9-_]/g, '_');
  const fileName = `Tax_Invoice_${safeName}.pdf`;
  const blob = doc.output('blob');

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `GST Tax Invoice ${invoice.number}`,
          text: `Invoice ${invoice.number} from ${business?.name || 'Shree Balaji Paper Products'}`,
          files: [file],
        });
        return { shared: true, downloaded: false };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { shared: false, cancelled: true };
      }
    }
  }

  // Fallback: trigger genuine PDF download
  doc.save(fileName);
  return { shared: false, downloaded: true };
}
