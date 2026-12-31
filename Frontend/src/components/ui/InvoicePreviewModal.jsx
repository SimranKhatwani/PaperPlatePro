/**
 * @file Full-screen responsive A4 portrait GST Tax Invoice Preview modal.
 * Uses the exact same buildInvoiceMeta() data as downloadInvoicePdf() and printInvoice(),
 * and integrates directly with index.css @media print (.print-invoice-root).
 */
import React, { useState } from 'react';
import { Download, Printer, X, ZoomIn, ZoomOut } from 'lucide-react';
import { buildInvoiceMeta, downloadInvoicePdf, INVOICE_COPIES } from '../../utils/invoiceDocument.js';
import { formatINR } from '../../utils/calculations.js';

export function InvoicePreviewModal({ invoice, context = {}, onClose, onPost = null, canPost = false }) {
  const [copyLabel, setCopyLabel] = useState(INVOICE_COPIES[0]);
  const [zoom, setZoom] = useState(1);

  if (!invoice) return null;

  const fullContext = { ...context, copyLabel };
  const m = buildInvoiceMeta(invoice, fullContext);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="print-overlay-shell fixed inset-0 z-50 bg-[#0F1E36]/65 backdrop-blur-[2px] flex flex-col">
      {/* Top Toolbar (hidden on print) */}
      <div className="print-hide shrink-0 bg-white border-b border-[#DCE5E1] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[14px] font-extrabold text-[#0F1E36] truncate">
            Invoice <span className="font-mono text-[#174236]">{m.invNo}</span>
          </span>
          <select
            value={copyLabel}
            onChange={(e) => setCopyLabel(e.target.value)}
            className="h-[32px] px-2.5 text-[12px] font-semibold text-[#0F1E36] bg-[#F5F8F7] border border-[#D4DFDA] rounded-md focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/30 cursor-pointer"
          >
            {INVOICE_COPIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="hidden sm:inline-flex items-center border border-[#D4DFDA] rounded-md bg-[#F5F8F7] h-[32px]">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(1))))}
              className="px-2 h-full hover:bg-[#E8F0ED] text-[#0F1E36] cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11.5px] font-bold tabular-nums text-[#174236] border-x border-[#D4DFDA]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.3, Number((z + 0.1).toFixed(1))))}
              className="px-2 h-full hover:bg-[#E8F0ED] text-[#0F1E36] cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => downloadInvoicePdf(invoice, fullContext)}
            className="inline-flex items-center gap-1.5 h-[32px] px-3 text-[12.5px] font-semibold rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 h-[32px] px-3 text-[12.5px] font-semibold rounded-md bg-white hover:bg-[#F4F8F6] text-[#0F1E36] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-[#2F6F5E]" /> Print
          </button>

          {invoice.status === 'DRAFT' && canPost && onPost && (
            <button
              type="button"
              onClick={() => onPost(invoice.invoice_id)}
              className="inline-flex items-center h-[32px] px-3 text-[12.5px] font-semibold rounded-md bg-[#2F6F5E] hover:bg-[#24594B] text-white cursor-pointer whitespace-nowrap"
            >
              Post Invoice
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-md bg-white hover:bg-slate-100 text-slate-600 border border-[#D4DFDA] cursor-pointer"
            title="Close Preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Preview Canvas */}
      <div className="print-overlay-scroll flex-1 overflow-auto no-scrollbar p-4 sm:p-6 flex justify-center items-start">
        <div
          className="print-invoice-root bg-white shadow-xl border border-[#CBD5D1] w-full max-w-[210mm] origin-top transition-transform duration-150"
          style={zoom !== 1 ? { transform: `scale(${zoom})`, marginBottom: zoom > 1 ? `${(zoom - 1) * 100}%` : 0 } : undefined}
        >
          {/* Forest Green Accent Strip */}
          <div className="h-[5px] bg-[#174236]" />

          {/* Centered Title Band */}
          <div className="text-center px-6 py-3 bg-[#F5F8F7] border-b border-[#CBD5D1]">
            <h1 className="text-[17px] font-extrabold tracking-[0.2em] text-[#174236] uppercase leading-tight">
              Tax Invoice
            </h1>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500 mt-0.5">
              {m.copyLabel}
            </p>
          </div>

          {/* Company Branding & Invoice Meta Header */}
          <div className="grid grid-cols-1 md:grid-cols-[1.5fr_1fr] border-b border-[#CBD5D1]">
            <div className="px-5 py-4 md:border-r border-b md:border-b-0 border-[#CBD5D1] flex items-start gap-3">
              {m.sellerLogo && (
                <img
                  src={m.sellerLogo}
                  alt={m.sellerName || 'Company Logo'}
                  className="w-12 h-12 object-contain border border-[#E2E8E5] rounded bg-white p-0.5 shrink-0"
                />
              )}
              <div className="min-w-0 text-[11.5px] leading-relaxed text-slate-600">
                {m.sellerName && (
                  <p className="text-[18px] font-extrabold text-[#0F1E36] tracking-tight leading-tight">
                    {m.sellerName}
                  </p>
                )}
                {m.sellerAddress && <p className="mt-1">{m.sellerAddress}</p>}
                {(m.sellerGstin || m.sellerStateLabel) && (
                  <div className="flex flex-wrap gap-x-4 mt-1 text-[#0F1E36]">
                    {m.sellerGstin && <span><span className="font-semibold text-slate-500">GSTIN:</span> <span className="font-mono font-bold">{m.sellerGstin}</span></span>}
                    {m.sellerStateLabel && <span><span className="font-semibold text-slate-500">State:</span> <span className="font-semibold">{m.sellerStateLabel}</span></span>}
                  </div>
                )}
                {(m.sellerPhone || m.sellerWebsite) && (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5 text-[11px]">
                    {m.sellerPhone && <span>Ph: {m.sellerPhone}</span>}
                    {m.sellerWebsite && <span>{m.sellerWebsite}</span>}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-4 flex flex-col justify-center space-y-1.5 text-[11.5px]">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Invoice Number</span>
                <span className="font-mono font-extrabold text-[#0F1E36] text-[13px]">{m.invNo}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Invoice Date</span>
                <span className="font-bold text-[#0F1E36]">{m.invDate}</span>
              </div>
              {m.dueDate && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Due Date</span>
                  <span className="font-bold text-[#0F1E36]">{m.dueDate}</span>
                </div>
              )}
              {m.soNo && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Sales Order No.</span>
                  <span className="font-mono font-bold text-[#0F1E36]">{m.soNo}</span>
                </div>
              )}
            </div>
          </div>

          {/* 3-Column Bill To / Ship To / Reference & Supply */}
          <div className="grid grid-cols-1 md:grid-cols-3 border-b border-[#CBD5D1] text-[11px] leading-relaxed">
            <div className="px-4 py-3 md:border-r border-b md:border-b-0 border-[#CBD5D1]">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#174236] mb-1">Bill To</p>
              <p className="text-[12.5px] font-extrabold text-[#0F1E36]">
                {m.custName}
                {m.custCode && <span className="text-[10.5px] font-semibold text-slate-500 ml-1">({m.custCode})</span>}
              </p>
              {m.billingAddress && <p className="text-slate-600 mt-0.5">{m.billingAddress}</p>}
              {m.custGstin && <p className="text-[#0F1E36] mt-0.5"><span className="font-semibold text-slate-500">GSTIN:</span> <span className="font-mono font-bold">{m.custGstin}</span></p>}
              {m.custStateLabel && <p className="text-slate-600"><span className="font-semibold text-slate-500">State:</span> {m.custStateLabel}</p>}
              {m.custPhone && <p className="text-slate-600"><span className="font-semibold text-slate-500">Contact:</span> {m.custPhone}</p>}
            </div>

            <div className="px-4 py-3 md:border-r border-b md:border-b-0 border-[#CBD5D1]">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#174236] mb-1">Ship To</p>
              <p className="text-slate-700">{m.shipAddress || m.billingAddress || '—'}</p>
              {m.custStateLabel && <p className="text-slate-600 mt-0.5"><span className="font-semibold text-slate-500">State:</span> {m.custStateLabel}</p>}
              <p className="text-[#0F1E36] mt-0.5"><span className="font-semibold text-slate-500">Place of Supply:</span> <span className="font-bold">{m.placeOfSupply}</span></p>
              {m.transportDetails && <p className="text-slate-600"><span className="font-semibold text-slate-500">Transport:</span> {m.transportDetails}</p>}
            </div>

            <div className="px-4 py-3">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#174236] mb-1">Reference &amp; Supply</p>
              <p className="text-[#0F1E36]"><span className="font-semibold text-slate-500">Supply Type:</span> <span className="font-bold">{m.supplyType}</span></p>
              {m.customerRef && <p className="text-slate-600"><span className="font-semibold text-slate-500">Customer Ref:</span> {m.customerRef}</p>}
              {m.reverseCharge && <p className="text-slate-600"><span className="font-semibold text-slate-500">Reverse Charge:</span> {m.reverseCharge}</p>}
              {m.ewayBill && <p className="text-slate-600"><span className="font-semibold text-slate-500">E-Way Bill:</span> <span className="font-mono">{m.ewayBill}</span></p>}
              {m.vehicleNumber && <p className="text-slate-600"><span className="font-semibold text-slate-500">Vehicle No.:</span> <span className="font-mono">{m.vehicleNumber}</span></p>}
            </div>
          </div>

          {/* 11-Column Goods / Product Details Table */}
          <div className="overflow-x-auto no-scrollbar">
            <table className="w-full border-collapse text-[10.8px]">
              <thead>
                <tr className="bg-[#174236] text-white text-[9.3px] uppercase tracking-wider">
                  <th className="py-2 px-1.5 text-center font-bold border-r border-white/15 w-7">#</th>
                  <th className="py-2 px-2.5 text-left font-bold border-r border-white/15">Description of Goods</th>
                  <th className="py-2 px-1.5 text-center font-bold border-r border-white/15">HSN/SAC</th>
                  <th className="py-2 px-1.5 text-right font-bold border-r border-white/15">Qty</th>
                  <th className="py-2 px-1.5 text-center font-bold border-r border-white/15">Unit</th>
                  <th className="py-2 px-2 text-right font-bold border-r border-white/15">Rate</th>
                  <th className="py-2 px-1.5 text-right font-bold border-r border-white/15">Disc.</th>
                  <th className="py-2 px-2 text-right font-bold border-r border-white/15">Taxable</th>
                  <th className="py-2 px-1.5 text-center font-bold border-r border-white/15">GST %</th>
                  <th className="py-2 px-2 text-right font-bold border-r border-white/15">Tax Amt</th>
                  <th className="py-2 px-2.5 text-right font-bold">Total</th>
                </tr>
              </thead>
              <tbody>
                {m.items.length > 0 ? m.items.map((it, idx) => (
                  <tr key={`${it.product_id}-${idx}`} className={`border-b border-[#E2E8E5] ${idx % 2 === 1 ? 'bg-[#FAFCFB]' : ''}`}>
                    <td className="py-2 px-1.5 text-center text-slate-500 border-r border-[#EDF2F0]">{it.index}</td>
                    <td className="py-2 px-2.5 font-bold text-[#0F1E36] border-r border-[#EDF2F0]">{it.product_name}</td>
                    <td className="py-2 px-1.5 text-center font-mono text-slate-600 border-r border-[#EDF2F0]">{it.hsn}</td>
                    <td className="py-2 px-1.5 text-right tabular-nums border-r border-[#EDF2F0]">{it.quantity}</td>
                    <td className="py-2 px-1.5 text-center text-slate-600 border-r border-[#EDF2F0]">{it.unit}</td>
                    <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap border-r border-[#EDF2F0]">{formatINR(it.unit_price)}</td>
                    <td className="py-2 px-1.5 text-right tabular-nums whitespace-nowrap border-r border-[#EDF2F0] text-slate-600">
                      {it.discount > 0 ? formatINR(it.discount) : '—'}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap border-r border-[#EDF2F0]">{formatINR(it.taxable_amount)}</td>
                    <td className="py-2 px-1.5 text-center tabular-nums border-r border-[#EDF2F0]">{it.gst_rate}%</td>
                    <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap border-r border-[#EDF2F0]">{formatINR(it.tax_amount)}</td>
                    <td className="py-2 px-2.5 text-right font-bold tabular-nums whitespace-nowrap text-[#0F1E36]">{formatINR(it.line_total)}</td>
                  </tr>
                )) : (
                  <tr><td colSpan={11} className="py-6 text-center text-slate-400">No line items</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {/* HSN / SAC GST Summary */}
          {m.hsnRows.length > 0 && (
            <div className="print-avoid-break px-4 py-3 bg-[#F8FBFA] border-b border-[#CBD5D1]">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#174236] mb-1.5">GST Tax Summary (HSN / SAC)</p>
              <div className="overflow-x-auto no-scrollbar border border-[#D4DFDA]">
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="bg-[#EEF4F1] text-[#174236] text-[9.2px] uppercase tracking-wider border-b border-[#D4DFDA]">
                      <th className="py-1.5 px-2.5 text-left font-bold border-r border-[#D4DFDA]">HSN / SAC</th>
                      <th className="py-1.5 px-2.5 text-right font-bold border-r border-[#D4DFDA]">Taxable Value</th>
                      {m.isInterState ? (
                        <>
                          <th className="py-1.5 px-2 text-center font-bold border-r border-[#D4DFDA]">IGST %</th>
                          <th className="py-1.5 px-2.5 text-right font-bold border-r border-[#D4DFDA]">IGST Amt</th>
                        </>
                      ) : (
                        <>
                          <th className="py-1.5 px-2 text-center font-bold border-r border-[#D4DFDA]">CGST %</th>
                          <th className="py-1.5 px-2.5 text-right font-bold border-r border-[#D4DFDA]">CGST Amt</th>
                          <th className="py-1.5 px-2 text-center font-bold border-r border-[#D4DFDA]">SGST %</th>
                          <th className="py-1.5 px-2.5 text-right font-bold border-r border-[#D4DFDA]">SGST Amt</th>
                        </>
                      )}
                      <th className="py-1.5 px-2.5 text-right font-bold">Total Tax</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.hsnRows.map((r, i) => (
                      <tr key={`${r.hsn}-${r.gst_rate}-${i}`} className="border-t border-[#E6ECE9] bg-white">
                        <td className="py-1.5 px-2.5 font-mono border-r border-[#E6ECE9]">{r.hsn}</td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums border-r border-[#E6ECE9]">{formatINR(r.taxable)}</td>
                        {m.isInterState ? (
                          <>
                            <td className="py-1.5 px-2 text-center tabular-nums border-r border-[#E6ECE9]">{r.gst_rate}%</td>
                            <td className="py-1.5 px-2.5 text-right tabular-nums border-r border-[#E6ECE9]">{formatINR(r.igst)}</td>
                          </>
                        ) : (
                          <>
                            <td className="py-1.5 px-2 text-center tabular-nums border-r border-[#E6ECE9]">{r.gst_rate / 2}%</td>
                            <td className="py-1.5 px-2.5 text-right tabular-nums border-r border-[#E6ECE9]">{formatINR(r.cgst)}</td>
                            <td className="py-1.5 px-2 text-center tabular-nums border-r border-[#E6ECE9]">{r.gst_rate / 2}%</td>
                            <td className="py-1.5 px-2.5 text-right tabular-nums border-r border-[#E6ECE9]">{formatINR(r.sgst)}</td>
                          </>
                        )}
                        <td className="py-1.5 px-2.5 text-right font-bold tabular-nums">{formatINR(r.total_tax)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Amount in Words + Payment/Bank (Left) | Financial Summary (Right) */}
          <div className="print-avoid-break grid grid-cols-1 md:grid-cols-[1.25fr_1fr] border-b border-[#CBD5D1] text-[11px]">
            <div className="px-4 py-3 md:border-r border-b md:border-b-0 border-[#CBD5D1] space-y-3">
              <div>
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#174236] mb-1">Amount Chargeable (in Words)</p>
                <div className="bg-[#F5F8F7] border border-[#DCE5E1] rounded px-3 py-2 font-bold text-[#0F1E36] text-[11.5px]">
                  {m.amountInWords}
                </div>
              </div>

              {(m.hasBankDetails || m.paymentTerms || m.amountPaid !== null) && (
                <div>
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#174236] mb-1">Payment &amp; Bank Details</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[10.8px] text-slate-700">
                    {m.bank.bankName && <p><span className="text-slate-500">Bank:</span> <span className="font-semibold">{m.bank.bankName}</span></p>}
                    {m.bank.accountHolder && <p><span className="text-slate-500">A/c Holder:</span> <span className="font-semibold">{m.bank.accountHolder}</span></p>}
                    {m.bank.accountNumber && <p><span className="text-slate-500">A/c No.:</span> <span className="font-mono font-semibold">{m.bank.accountNumber}</span></p>}
                    {m.bank.ifsc && <p><span className="text-slate-500">IFSC:</span> <span className="font-mono font-semibold">{m.bank.ifsc}</span></p>}
                    {m.bank.branchName && <p><span className="text-slate-500">Branch:</span> <span className="font-semibold">{m.bank.branchName}</span></p>}
                    {m.bank.upiId && <p><span className="text-slate-500">UPI ID:</span> <span className="font-mono font-semibold">{m.bank.upiId}</span></p>}
                    {m.paymentTerms && <p><span className="text-slate-500">Terms:</span> <span className="font-semibold">{m.paymentTerms}</span></p>}
                    {m.amountPaid !== null && (
                      <>
                        <p><span className="text-slate-500">Amount Paid:</span> <span className="font-bold text-[#174236] tabular-nums">{formatINR(m.amountPaid)}</span></p>
                        <p><span className="text-slate-500">Balance Due:</span> <span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(m.balanceDue ?? 0)}</span></p>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between text-[11.2px]">
              <div className="divide-y divide-[#EDF2F0]">
                <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">Total Quantity</span><span className="font-bold tabular-nums text-[#0F1E36]">{m.totalQty}</span></div>
                <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">Taxable Subtotal</span><span className="font-bold tabular-nums text-[#0F1E36]">{formatINR(m.taxable)}</span></div>
                {m.totalDiscount > 0 && <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">Total Discount</span><span className="tabular-nums text-red-700">- {formatINR(m.totalDiscount)}</span></div>}
                {!m.isInterState ? (
                  <>
                    <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">CGST</span><span className="tabular-nums">{formatINR(m.totalCgst)}</span></div>
                    <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">SGST</span><span className="tabular-nums">{formatINR(m.totalSgst)}</span></div>
                  </>
                ) : (
                  <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">IGST</span><span className="tabular-nums">{formatINR(m.totalIgst)}</span></div>
                )}
                <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">Total Tax Amount</span><span className="font-bold tabular-nums text-[#0F1E36]">{formatINR(m.totalTax)}</span></div>
                {m.freightCharges > 0 && <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">Freight Charges</span><span className="tabular-nums">{formatINR(m.freightCharges)}</span></div>}
                {m.otherCharges > 0 && <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">Other Charges</span><span className="tabular-nums">{formatINR(m.otherCharges)}</span></div>}
                {Math.abs(m.roundOff) > 0 && <div className="flex justify-between px-4 py-1.5"><span className="text-slate-500">Round Off</span><span className="tabular-nums">{formatINR(m.roundOff)}</span></div>}
              </div>
              <div className="flex justify-between items-center px-4 py-2.5 bg-[#174236] text-white text-[14px] font-extrabold">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatINR(m.grandTotal)}</span>
              </div>
            </div>
          </div>

          {/* Footer: Terms & Declaration (Left) | Signatures (Right) */}
          <div className="print-avoid-break grid grid-cols-1 md:grid-cols-[1.25fr_1fr] text-[10.5px]">
            <div className="px-4 py-3 md:border-r border-b md:border-b-0 border-[#CBD5D1] text-slate-600">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#174236] mb-1">Terms &amp; Conditions</p>
              <ol className="list-decimal list-inside space-y-0.5 leading-snug">
                {m.terms.map((t, idx) => <li key={idx}>{t}</li>)}
              </ol>
              {m.declaration && (
                <p className="mt-2 italic text-slate-500 text-[10px]">{m.declaration}</p>
              )}
            </div>

            <div className="px-4 py-3 flex flex-col justify-between">
              <p className="text-[11px] font-bold text-[#0F1E36] text-right">
                {m.sellerName ? `For ${m.sellerName}` : '\u00A0'}
              </p>
              <div className="grid grid-cols-2 gap-6 mt-10 text-center text-[10px] text-slate-500">
                <div className="border-t border-slate-400 pt-1">Customer Signature</div>
                <div className="border-t border-slate-400 pt-1">Authorised Signatory</div>
              </div>
            </div>
          </div>

          {/* Closing Strip */}
          <div className="border-t border-[#CBD5D1] bg-[#F5F8F7] px-5 py-1.5 flex items-center justify-between text-[9.5px] text-slate-500">
            <span>{m.sellerName ? `${m.sellerName} · ${m.invNo}` : m.invNo}</span>
            <span>Computer-generated GST Tax Invoice</span>
          </div>
        </div>
      </div>
    </div>
  );
}
