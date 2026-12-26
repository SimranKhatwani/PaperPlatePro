import React, { useEffect, useState } from 'react';
import { Download, Printer, Share2, X, Ban, CheckCircle2 } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { BrandMark, Button } from '../ui/Primitives.jsx';
import {
  buildHsnTaxSummary,
  formatDate,
  formatINR,
  getStateCode,
  numberToIndianWords,
  round2,
} from '../../utils/calculations.js';
import { downloadInvoicePdf, shareInvoicePdf } from '../../utils/invoicePdf.js';

export function InvoicePreviewModal() {
  const {
    activeInvoice: invoice,
    invoiceAutoPrint,
    closeInvoicePreview,
    db,
    toast,
    cancelSalesInvoice,
    askConfirm,
  } = useErp();

  const [busy, setBusy] = useState(false);

  // Prevent background page scrolling while invoice preview is open
  useEffect(() => {
    if (!invoice) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [invoice]);

  useEffect(() => {
    if (invoice && invoiceAutoPrint) {
      const timer = setTimeout(() => {
        window.print();
      }, 280);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [invoice, invoiceAutoPrint]);

  if (!invoice) return null;

  const business = db.business;
  const settings = db.invoiceSettings;
  const customer = db.customers.find((c) => c.id === invoice.customerId);
  const isInterState = Boolean(invoice.isInterState);
  const isCancelled = invoice.status === 'Cancelled';
  const items = invoice.items || [];
  const hsnSummary = buildHsnTaxSummary(items, isInterState);
  const paidAmount = round2(invoice.paidAmount || 0);
  const balanceDue = round2(Math.max(0, Number(invoice.grandTotal || 0) - paidAmount));

  const handleDownload = () => {
    try {
      setBusy(true);
      downloadInvoicePdf(invoice, business, settings, customer);
      toast(`Downloaded real PDF for Invoice ${invoice.number}.`, 'success');
    } catch (err) {
      console.error('PDF generation failed:', err);
      toast('Could not generate PDF. Please try Print Preview → Save as PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleShare = async () => {
    try {
      setBusy(true);
      const res = await shareInvoicePdf(invoice, business, settings, customer);
      if (res.shared) {
        toast(`Shared Invoice ${invoice.number} PDF.`, 'success');
      } else if (res.downloaded) {
        toast(`Exported Invoice ${invoice.number} PDF for sharing.`, 'success');
      }
    } catch (err) {
      console.error('Share PDF error:', err);
      toast('Could not share invoice PDF.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    const ok = await askConfirm({
      title: `Cancel Invoice ${invoice.number}?`,
      message:
        'This will mark the invoice as Cancelled, restore all sold finished goods packets back to inventory, create a stock ledger reversal entry, and remove the receivable balance.',
      confirmLabel: 'Cancel Invoice & Reverse',
      danger: true,
    });
    if (ok) {
      cancelSalesInvoice(invoice.id);
    }
  };

  return (
    <div
      className="print-overlay-shell fixed inset-0 z-50 flex flex-col bg-[#16202F]/80 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Tax Invoice ${invoice.number}`}
    >
      {/* Fixed Non-Overlapping Top Action Bar */}
      <div className="print-hide shrink-0 relative z-30 bg-[#0F1E36] text-white border-b border-white/10 px-4 sm:px-6 py-3.5 shadow-lg flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base font-semibold tracking-tight truncate">
            Tax Invoice {invoice.number}
          </span>
          <span className="text-xs sm:text-sm text-slate-300 hidden md:inline whitespace-nowrap">
            {isCancelled
              ? 'Cancelled'
              : `${invoice.status} · ${isInterState ? 'Inter-State IGST' : 'Intra-State CGST + SGST'}`}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button variant="accent" size="sm" onClick={handleDownload} disabled={busy}>
            <Download className="w-4 h-4" />
            Download PDF
          </Button>
          <Button variant="secondary" size="sm" onClick={handlePrint}>
            <Printer className="w-4 h-4" />
            Print A4
          </Button>
          <Button variant="secondary" size="sm" onClick={handleShare} disabled={busy}>
            <Share2 className="w-4 h-4" />
            Share / Export
          </Button>
          {!isCancelled && (
            <Button variant="dangerOutline" size="sm" onClick={handleCancel}>
              <Ban className="w-4 h-4" />
              Cancel Invoice
            </Button>
          )}
          <button
            type="button"
            onClick={closeInvoicePreview}
            className="ml-1 p-2 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close invoice preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Dedicated Independent Scroll Region (never overlaps toolbar) */}
      <div className="print-overlay-scroll flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 lg:px-10 py-6 sm:py-8">
        <div className="flex justify-center">
          <article
            id="printable-invoice"
            className="print-invoice-root relative w-full max-w-[224mm] bg-white rounded-md shadow-2xl border border-slate-200 overflow-hidden text-[#0F1E36] print:rounded-none print:border-none print:shadow-none print:max-w-none print:overflow-visible"
          >
            {/* Top Navy Brand Bar */}
            <div className="h-2 bg-[#0F1E36]" />

            {/* Cancelled Watermark */}
            {isCancelled && (
              <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-20 overflow-hidden">
                <span className="text-6xl sm:text-8xl font-bold tracking-widest text-red-600/15 -rotate-35 border-4 border-red-600/20 px-8 py-3">
                  CANCELLED
                </span>
              </div>
            )}

            <div className="relative z-10 p-6 sm:p-10 print:p-0 print:pt-4">
              {/* Document Title Strip */}
              <div className="flex items-center justify-between mb-5">
                <div>
                  <p className="text-xs font-bold tracking-[0.14em] text-[#2F6F5E]">
                    TAX INVOICE
                  </p>
                </div>
                <p className="text-xs font-medium text-slate-500">
                  Original for Recipient
                </p>
              </div>

              {/* Company Header + Invoice Meta Card */}
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 pb-6 border-b border-slate-200">
                <div className="flex items-start gap-4 min-w-0">
                  <BrandMark size={50} />
                  <div className="min-w-0">
                    <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F1E36] leading-tight">
                      {business.name}
                    </h2>
                    <p className="text-sm text-slate-600 mt-1 leading-relaxed max-w-md">
                      {business.address}, {business.city}, {business.state} – {business.pincode}
                    </p>
                    <p className="text-sm text-slate-600 mt-1">
                      Phone: {business.phone} &middot; {business.email}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono font-semibold text-[#0F1E36]">
                      <span>GSTIN: {business.gstin}</span>
                      <span>PAN: {business.pan}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      State: {business.state} (Code {getStateCode(business.state)})
                    </p>
                  </div>
                </div>

                <div className="md:w-72 shrink-0 bg-[#F8FAFC] border border-slate-200 rounded-md p-4 text-sm space-y-2">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Invoice No.</span>
                    <span className="font-mono font-semibold text-[#0F1E36]">{invoice.number}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Invoice Date</span>
                    <span className="font-medium tabular-nums">{formatDate(invoice.date)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Due Date</span>
                    <span className="font-medium tabular-nums">{formatDate(invoice.dueDate || invoice.date)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Place of Supply</span>
                    <span className="font-medium text-right">
                      {invoice.customerState} ({getStateCode(invoice.customerState)})
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Reverse Charge</span>
                    <span className="font-medium">{invoice.reverseCharge ? 'Yes' : 'No'}</span>
                  </div>
                </div>
              </div>

              {/* Bill To & Ship To */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-5 border-b border-slate-200 text-sm">
                <div>
                  <p className="text-xs font-bold tracking-wider text-[#2F6F5E] mb-1.5">BILL TO</p>
                  <p className="font-bold text-base text-[#0F1E36]">{invoice.customerName}</p>
                  <p className="text-slate-600 mt-1 leading-relaxed">
                    {invoice.billingAddress || customer?.billingAddress || '—'}
                  </p>
                  <p className="mt-1.5 font-mono text-xs font-semibold text-[#0F1E36]">
                    GSTIN: {invoice.customerGstin || customer?.gstin || 'Unregistered'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    State: {invoice.customerState} ({getStateCode(invoice.customerState)})
                    {invoice.customerPhone || customer?.phone ? ` · Ph: ${invoice.customerPhone || customer?.phone}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold tracking-wider text-[#2F6F5E] mb-1.5">SHIP TO</p>
                  <p className="font-bold text-base text-[#0F1E36]">{invoice.customerName}</p>
                  <p className="text-slate-600 mt-1 leading-relaxed">
                    {invoice.shippingAddress || customer?.shippingAddress || invoice.billingAddress || '—'}
                  </p>
                  {invoice.orderRef && (
                    <p className="mt-1.5 text-xs text-slate-600">
                      Order / PO Ref:{' '}
                      <span className="font-mono font-semibold text-[#0F1E36]">{invoice.orderRef}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Line Items Table */}
              <div className="mt-6 overflow-x-auto border border-slate-300 rounded-sm">
                <table className="w-full border-collapse text-[13px] print:text-[11px]">
                  <thead>
                    <tr className="bg-[#0F1E36] text-white">
                      <th className="px-2.5 py-3 text-center w-9 font-semibold border-r border-white/10">#</th>
                      <th className="px-3 py-3 text-left font-semibold border-r border-white/10">Item Description</th>
                      <th className="px-2.5 py-3 text-center w-16 font-semibold border-r border-white/10">HSN</th>
                      <th className="px-2.5 py-3 text-right w-16 font-semibold border-r border-white/10">Qty</th>
                      <th className="px-2 py-3 text-center w-12 font-semibold border-r border-white/10">Unit</th>
                      <th className="px-2.5 py-3 text-right w-20 font-semibold border-r border-white/10">Rate</th>
                      <th className="px-2 py-3 text-right w-14 font-semibold border-r border-white/10">Disc</th>
                      <th className="px-2.5 py-3 text-right w-24 font-semibold border-r border-white/10">Taxable</th>
                      {isInterState ? (
                        <th className="px-2.5 py-3 text-right w-24 font-semibold border-r border-white/10">IGST</th>
                      ) : (
                        <>
                          <th className="px-2.5 py-3 text-right w-20 font-semibold border-r border-white/10">CGST</th>
                          <th className="px-2.5 py-3 text-right w-20 font-semibold border-r border-white/10">SGST</th>
                        </>
                      )}
                      <th className="px-3 py-3 text-right w-26 font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((it, idx) => (
                      <tr key={idx} className={idx % 2 === 1 ? 'bg-[#F9FBFD]' : 'bg-white'}>
                        <td className="px-2.5 py-3 text-center tabular-nums text-slate-500 border-r border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-3 border-r border-slate-200">
                          <p className="font-semibold text-[#0F1E36]">{it.productName}</p>
                          {it.spec && <p className="text-xs text-slate-500 mt-0.5">{it.spec}</p>}
                        </td>
                        <td className="px-2.5 py-3 text-center font-mono text-xs text-slate-600 border-r border-slate-200">
                          {it.hsn || '4823'}
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums font-medium border-r border-slate-200">
                          {it.qty}
                        </td>
                        <td className="px-2 py-3 text-center text-slate-600 border-r border-slate-200">
                          {it.unit || 'Pkt'}
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums border-r border-slate-200">
                          {Number(it.rate || 0).toFixed(2)}
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums text-slate-500 border-r border-slate-200">
                          {Number(it.discountPct || 0).toFixed(1)}%
                        </td>
                        <td className="px-2.5 py-3 text-right tabular-nums border-r border-slate-200">
                          {Number(it.taxableValue || 0).toFixed(2)}
                        </td>
                        {isInterState ? (
                          <td className="px-2.5 py-3 text-right tabular-nums border-r border-slate-200">
                            <div>{Number(it.igstAmount || 0).toFixed(2)}</div>
                            <div className="text-[11px] text-slate-500">{it.igstRate}%</div>
                          </td>
                        ) : (
                          <>
                            <td className="px-2.5 py-3 text-right tabular-nums border-r border-slate-200">
                              <div>{Number(it.cgstAmount || 0).toFixed(2)}</div>
                              <div className="text-[11px] text-slate-500">{it.cgstRate}%</div>
                            </td>
                            <td className="px-2.5 py-3 text-right tabular-nums border-r border-slate-200">
                              <div>{Number(it.sgstAmount || 0).toFixed(2)}</div>
                              <div className="text-[11px] text-slate-500">{it.sgstRate}%</div>
                            </td>
                          </>
                        )}
                        <td className="px-3 py-3 text-right tabular-nums font-semibold text-[#0F1E36]">
                          {Number(it.lineTotal || 0).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Amount in Words + Totals Box */}
              <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-5 print-avoid-break">
                <div className="md:col-span-7 bg-[#F2F7F5] border border-[#CFE2DA] rounded-md p-5 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-bold tracking-wider text-[#2F6F5E] mb-2">
                      AMOUNT CHARGEABLE (IN WORDS)
                    </p>
                    <p className="text-[15px] font-semibold text-[#0F1E36] leading-relaxed">
                      {numberToIndianWords(invoice.grandTotal)}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 mt-4 pt-3 border-t border-[#D4E5DE]">
                    Pricing: {invoice.taxInclusive ? 'GST Inclusive' : 'GST Exclusive'} &middot;{' '}
                    {isInterState ? 'Inter-State Supply (IGST)' : 'Intra-State Supply (CGST + SGST)'}
                  </p>
                </div>

                <div className="md:col-span-5 text-sm border border-slate-200 rounded-md overflow-hidden">
                  <div className="p-4 space-y-2 bg-white">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Sub Total</span>
                      <span className="tabular-nums font-medium">{formatINR(invoice.subTotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Discount</span>
                      <span className="tabular-nums text-slate-600">-{formatINR(invoice.totalDiscount)}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold">
                      <span className="text-[#0F1E36]">Taxable Value</span>
                      <span className="tabular-nums">{formatINR(invoice.taxableTotal)}</span>
                    </div>
                    {isInterState ? (
                      <div className="flex justify-between">
                        <span className="text-slate-600">IGST</span>
                        <span className="tabular-nums">{formatINR(invoice.igstTotal)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-600">CGST</span>
                          <span className="tabular-nums">{formatINR(invoice.cgstTotal)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">SGST</span>
                          <span className="tabular-nums">{formatINR(invoice.sgstTotal)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-600">Round Off</span>
                      <span className="tabular-nums">
                        {Number(invoice.roundOff || 0) >= 0 ? '+' : ''}
                        {formatINR(invoice.roundOff)}
                      </span>
                    </div>
                  </div>
                  <div className="bg-[#0F1E36] text-white px-4 py-3 flex justify-between items-center font-bold text-base">
                    <span>Grand Total</span>
                    <span className="tabular-nums">{formatINR(invoice.grandTotal)}</span>
                  </div>
                  <div className="px-4 py-2.5 bg-[#F8FAFC] space-y-1 text-xs">
                    <div className="flex justify-between text-[#1E5E4B]">
                      <span>Amount Paid</span>
                      <span className="tabular-nums font-semibold">{formatINR(paidAmount)}</span>
                    </div>
                    <div className={`flex justify-between font-bold ${balanceDue > 0 ? 'text-amber-700' : 'text-[#1E5E4B]'}`}>
                      <span>Balance Due</span>
                      <span className="tabular-nums">{formatINR(balanceDue)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* HSN / SAC Tax Summary */}
              {hsnSummary.length > 0 && (
                <div className="mt-6 print-avoid-break">
                  <p className="text-xs font-bold tracking-wide text-[#0F1E36] mb-2">
                    HSN / SAC Tax Breakup
                  </p>
                  <div className="overflow-x-auto border border-slate-200 rounded-sm">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F1F5F9] text-[#0F1E36] border-b border-slate-200">
                          <th className="px-3 py-2 text-center font-semibold border-r border-slate-200">HSN / SAC</th>
                          <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">Taxable Value</th>
                          {isInterState ? (
                            <>
                              <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">IGST Rate</th>
                              <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">IGST Amount</th>
                            </>
                          ) : (
                            <>
                              <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">CGST Rate</th>
                              <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">CGST Amount</th>
                              <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">SGST Rate</th>
                              <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">SGST Amount</th>
                            </>
                          )}
                          <th className="px-3 py-2 text-right font-semibold">Total Tax</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {hsnSummary.map((r, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2 text-center font-mono border-r border-slate-200">{r.hsn}</td>
                            <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200">
                              {formatINR(r.taxableValue)}
                            </td>
                            {isInterState ? (
                              <>
                                <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200">{r.igstRate}%</td>
                                <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200">
                                  {formatINR(r.igstAmount)}
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200">{r.cgstRate}%</td>
                                <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200">
                                  {formatINR(r.cgstAmount)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200">{r.sgstRate}%</td>
                                <td className="px-3 py-2 text-right tabular-nums border-r border-slate-200">
                                  {formatINR(r.sgstAmount)}
                                </td>
                              </>
                            )}
                            <td className="px-3 py-2 text-right tabular-nums font-semibold">
                              {formatINR(r.totalTax)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Bank Details / Terms / Signatory */}
              <div className="mt-6 grid grid-cols-1 md:grid-cols-3 border border-slate-200 rounded-md overflow-hidden text-xs print-avoid-break">
                <div className="p-4 border-b md:border-b-0 md:border-r border-slate-200 space-y-1.5 bg-[#FAFBFD]">
                  <p className="text-[11px] font-bold tracking-wider text-[#2F6F5E] mb-1.5">BANK DETAILS</p>
                  <p><span className="text-slate-500">Bank:</span> {settings.bankName || business.bankName}</p>
                  <p className="font-mono"><span className="text-slate-500 font-sans">A/C:</span> {settings.accountNo || business.accountNo}</p>
                  <p className="font-mono"><span className="text-slate-500 font-sans">IFSC:</span> {settings.ifsc || business.ifsc}</p>
                  <p><span className="text-slate-500">Branch:</span> {settings.branch || business.branch}</p>
                  <p className="font-mono break-all"><span className="text-slate-500 font-sans">UPI:</span> {settings.upiId}</p>
                </div>
                <div className="p-4 border-b md:border-b-0 md:border-r border-slate-200 bg-white">
                  <p className="text-[11px] font-bold tracking-wider text-[#2F6F5E] mb-1.5">TERMS &amp; CONDITIONS</p>
                  <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">{settings.terms}</p>
                </div>
                <div className="p-4 flex flex-col justify-between items-center text-center min-h-[135px] bg-white">
                  <p className="text-xs font-semibold text-[#0F1E36]">For {business.name}</p>
                  <div className="w-full pt-10">
                    <div className="border-t border-slate-400 mx-4 mb-1.5" />
                    <p className="text-xs text-slate-600">{settings.signatoryLabel || 'Authorized Signatory'}</p>
                  </div>
                </div>
              </div>

              {/* Footer note */}
              <div className="mt-5 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
                <span>This is a computer-generated GST Tax Invoice.</span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#2F6F5E]" />
                  {business.name} &middot; FY {business.financialYear}
                </span>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
