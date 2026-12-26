import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Eye, Download, Printer, Share2, Ban, ArrowRight } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { DataTable } from '../ui/DataTable.jsx';
import { calculateDocumentTotals, formatDate, formatINR, formatQty, round2, todayISO } from '../../utils/calculations.js';
import { downloadInvoicePdf, shareInvoicePdf } from '../../utils/invoicePdf.js';

export function SalesPage() {
  const {
    db,
    createSalesOrder,
    createSalesInvoice,
    cancelSalesInvoice,
    createSalesReturn,
    openInvoicePreview,
    askConfirm,
    toast,
  } = useErp();

  const [tab, setTab] = useState('invoices');
  const [docModalMode, setDocModalMode] = useState(null); // 'invoice' | 'order' | null
  const [retOpen, setRetOpen] = useState(false);

  const defaultProduct = db.finishedProducts[0];
  const [docForm, setDocForm] = useState({
    customerId: db.customers[0]?.id || '',
    date: todayISO(),
    dueDate: todayISO(),
    orderRef: '',
    sourceOrderId: null,
    taxInclusive: false,
    reverseCharge: false,
    paidAmount: 0,
    paymentMode: 'UPI',
    notes: '',
    items: [{ productId: defaultProduct?.id || '', qty: 10, rate: defaultProduct?.sellingPrice || 0, discountPct: 0, gstRate: defaultProduct?.gstRate ?? 12 }],
  });

  const [retForm, setRetForm] = useState({
    date: todayISO(),
    invoiceId: db.salesInvoices.find((i) => i.status !== 'Cancelled')?.id || '',
    productId: defaultProduct?.id || '',
    qty: 1,
    rate: defaultProduct?.sellingPrice || 0,
    gstRate: defaultProduct?.gstRate ?? 12,
    condition: 'Good',
    reason: '',
  });

  const selectedCustomer = db.customers.find((c) => c.id === docForm.customerId);

  const docCalc = useMemo(() => {
    const hydrated = docForm.items.map((it) => {
      const fp = db.finishedProducts.find((p) => p.id === it.productId);
      return {
        ...it,
        productName: fp?.name || '',
        spec: fp ? `${fp.size} · ${fp.gsm} GSM · ${fp.pcsPerPacket} pcs/${fp.packUnit}` : '',
        hsn: fp?.hsn || '4823',
        unit: fp?.packUnit || 'Pkt',
        availStock: fp?.packedStock || 0,
      };
    });
    return calculateDocumentTotals(
      hydrated,
      selectedCustomer?.state || db.business.state,
      db.business.state,
      docForm.taxInclusive
    );
  }, [docForm.items, docForm.taxInclusive, selectedCustomer, db.finishedProducts, db.business.state]);

  const openNewDoc = (mode, fromOrder = null) => {
    setDocModalMode(mode);
    if (fromOrder) {
      setDocForm({
        customerId: fromOrder.customerId,
        date: todayISO(),
        dueDate: todayISO(),
        orderRef: fromOrder.number,
        sourceOrderId: fromOrder.id,
        taxInclusive: Boolean(fromOrder.taxInclusive),
        reverseCharge: false,
        paidAmount: 0,
        paymentMode: 'UPI',
        notes: fromOrder.notes || '',
        items: (fromOrder.items || []).map((it) => ({
          productId: it.productId,
          qty: it.qty,
          rate: it.rate,
          discountPct: it.discountPct || 0,
          gstRate: it.gstRate ?? 12,
        })),
      });
    } else {
      const fp = db.finishedProducts[0];
      const due = new Date();
      due.setDate(due.getDate() + Number(db.invoiceSettings.defaultDueDays || 15));
      const dueIso = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
      setDocForm({
        customerId: db.customers[0]?.id || '',
        date: todayISO(),
        dueDate: dueIso,
        orderRef: '',
        sourceOrderId: null,
        taxInclusive: Boolean(db.invoiceSettings.taxInclusiveDefault),
        reverseCharge: false,
        paidAmount: 0,
        paymentMode: 'UPI',
        notes: '',
        items: [{ productId: fp?.id || '', qty: 10, rate: fp?.sellingPrice || 0, discountPct: 0, gstRate: fp?.gstRate ?? 12 }],
      });
    }
  };

  const handleProductChange = (idx, productId) => {
    const fp = db.finishedProducts.find((p) => p.id === productId);
    setDocForm((prev) => ({
      ...prev,
      items: prev.items.map((l, i) =>
        i === idx
          ? { ...l, productId, rate: fp?.sellingPrice || 0, gstRate: fp?.gstRate ?? 12 }
          : l
      ),
    }));
  };

  const handleSaveDoc = (e) => {
    e.preventDefault();
    if (!docForm.customerId) return toast('Select a customer.', 'error');
    const valid = docCalc.items.filter((it) => it.productId && Number(it.qty) > 0);
    if (valid.length === 0) return toast('Add at least one valid product.', 'error');

    if (docModalMode === 'order') {
      createSalesOrder({ ...docForm, items: valid });
      setDocModalMode(null);
    } else {
      const created = createSalesInvoice({ ...docForm, items: valid });
      if (created) {
        setDocModalMode(null);
        setTab('invoices');
        // Immediately open the crisp A4 Tax Invoice Preview for instant PDF / Print
        openInvoicePreview(created.id, false);
      }
    }
  };

  const handleQuickPdf = (inv) => {
    const cust = db.customers.find((c) => c.id === inv.customerId);
    downloadInvoicePdf(inv, db.business, db.invoiceSettings, cust);
    toast(`Downloaded PDF for ${inv.number}.`, 'success');
  };

  const handleQuickShare = async (inv) => {
    const cust = db.customers.find((c) => c.id === inv.customerId);
    const res = await shareInvoicePdf(inv, db.business, db.invoiceSettings, cust);
    if (res.shared) toast(`Shared ${inv.number}.`, 'success');
    else if (res.downloaded) toast(`Exported ${inv.number} PDF.`, 'success');
  };

  const tabs = [
    { id: 'invoices', label: 'GST Invoices', count: db.salesInvoices.length },
    { id: 'orders', label: 'Sales Orders', count: db.salesOrders.length },
    { id: 'returns', label: 'Sales Returns', count: db.salesReturns.length },
    { id: 'creditNotes', label: 'Credit Notes', count: db.creditNotes.length },
  ];

  const invoiceCols = [
    {
      key: 'number',
      label: 'Invoice No.',
      render: (r) => (
        <button
          type="button"
          onClick={() => openInvoicePreview(r.id, false)}
          className="font-mono text-[12.5px] font-semibold text-[#0F1E36] hover:text-[#2F6F5E] hover:underline cursor-pointer"
        >
          {r.number}
        </button>
      ),
    },
    { key: 'date', label: 'Date', render: (r) => <span className="tabular-nums">{formatDate(r.date)}</span> },
    {
      key: 'customerName',
      label: 'Customer',
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F1E36]">{r.customerName}</p>
          <p className="text-[12.5px] text-slate-500">{r.customerState} &middot; {r.isInterState ? 'IGST' : 'CGST+SGST'}</p>
        </div>
      ),
    },
    { key: 'taxableTotal', label: 'Taxable', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.taxableTotal)}</span> },
    { key: 'taxTotal', label: 'GST', align: 'right', render: (r) => <span className="tabular-nums text-slate-600">{formatINR(r.taxTotal)}</span> },
    { key: 'grandTotal', label: 'Grand Total', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#0F1E36]">{formatINR(r.grandTotal)}</span> },
    {
      key: 'balance',
      label: 'Balance Due',
      align: 'right',
      sortValue: (r) => (r.status === 'Cancelled' ? 0 : Math.max(0, r.grandTotal - (r.paidAmount || 0))),
      render: (r) => {
        const due = r.status === 'Cancelled' ? 0 : Math.max(0, round2(r.grandTotal - (r.paidAmount || 0)));
        return <span className={`tabular-nums font-medium ${due > 0 ? 'text-amber-700' : 'text-slate-500'}`}>{formatINR(due)}</span>;
      },
    },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-0.5">
          <button type="button" onClick={() => openInvoicePreview(r.id, false)} className="p-1.5 rounded text-slate-600 hover:text-[#0F1E36] hover:bg-slate-100 cursor-pointer" title="View Invoice">
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => handleQuickPdf(r)} className="p-1.5 rounded text-[#2F6F5E] hover:bg-[#F2F7F5] cursor-pointer" title="Download PDF">
            <Download className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => openInvoicePreview(r.id, true)} className="p-1.5 rounded text-slate-600 hover:text-[#0F1E36] hover:bg-slate-100 cursor-pointer" title="Print A4">
            <Printer className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => handleQuickShare(r)} className="p-1.5 rounded text-slate-500 hover:text-[#0F1E36] hover:bg-slate-100 cursor-pointer" title="Share / Export PDF">
            <Share2 className="w-3.5 h-3.5" />
          </button>
          {r.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={async () => {
                const ok = await askConfirm({
                  title: `Cancel Invoice ${r.number}?`,
                  message: 'Restores finished goods stock back to inventory and reverses receivable balance.',
                  confirmLabel: 'Cancel Invoice',
                  danger: true,
                });
                if (ok) cancelSalesInvoice(r.id);
              }}
              className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
              title="Cancel Invoice"
            >
              <Ban className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const orderCols = [
    { key: 'number', label: 'Order No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
    { key: 'date', label: 'Order Date', render: (r) => formatDate(r.date) },
    { key: 'customerName', label: 'Customer', render: (r) => <span className="font-medium text-[#0F1E36]">{r.customerName}</span> },
    { key: 'deliveryDate', label: 'Delivery Due', render: (r) => formatDate(r.deliveryDate) },
    { key: 'grandTotal', label: 'Order Value', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatINR(r.grandTotal)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Action',
      align: 'right',
      render: (r) =>
        r.status !== 'Invoiced' ? (
          <Button variant="accent" size="sm" onClick={() => openNewDoc('invoice', r)}>
            Convert <ArrowRight className="w-3 h-3" />
          </Button>
        ) : (
          <span className="text-[12.5px] text-slate-400">Billed</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales & GST Billing"
        subtitle="Manage sales orders, intra/inter-state GST invoices, real PDF downloads, A4 print previews, returns, and credit notes."
        actions={
          <>
            <Button variant="secondary" onClick={() => setRetOpen(true)}>Sales Return</Button>
            <Button variant="secondary" onClick={() => openNewDoc('order')}>New Sales Order</Button>
            <Button variant="primary" onClick={() => openNewDoc('invoice')}>
              <Plus className="w-4 h-4" />
              Create GST Invoice
            </Button>
          </>
        }
      />

      <SectionTabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'invoices' && (
        <DataTable
          columns={invoiceCols}
          data={db.salesInvoices}
          searchKeys={['number', 'customerName', 'customerGstin', 'orderRef']}
          searchPlaceholder="Search invoice no., customer, GSTIN..."
          filters={[
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'Paid', label: 'Paid' },
                { value: 'Partially Paid', label: 'Partially Paid' },
                { value: 'Unpaid', label: 'Unpaid' },
                { value: 'Cancelled', label: 'Cancelled' },
              ],
            },
          ]}
        />
      )}

      {tab === 'orders' && (
        <DataTable
          columns={orderCols}
          data={db.salesOrders}
          searchKeys={['number', 'customerName']}
          searchPlaceholder="Search sales orders..."
        />
      )}

      {tab === 'returns' && (
        <DataTable
          columns={[
            { key: 'number', label: 'Return No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'invoiceNo', label: 'Invoice Ref', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'customerName', label: 'Customer' },
            { key: 'productName', label: 'Product' },
            { key: 'qty', label: 'Qty', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.qty, r.unit)}</span> },
            { key: 'condition', label: 'Condition', render: (r) => <StatusText status={r.condition} /> },
            { key: 'total', label: 'Total', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatINR(r.total)}</span> },
          ]}
          data={db.salesReturns}
          searchKeys={['number', 'invoiceNo', 'customerName', 'productName']}
          searchPlaceholder="Search sales returns..."
        />
      )}

      {tab === 'creditNotes' && (
        <DataTable
          columns={[
            { key: 'number', label: 'Credit Note No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'invoiceNo', label: 'Invoice Ref', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'customerName', label: 'Customer' },
            { key: 'salesReturnNo', label: 'Return Ref', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'reason', label: 'Reason' },
            { key: 'amount', label: 'Credit Amount', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#1E5E4B]">{formatINR(r.amount)}</span> },
          ]}
          data={db.creditNotes}
          searchKeys={['number', 'customerName', 'invoiceNo']}
          searchPlaceholder="Search credit notes..."
        />
      )}

      {/* Create Sales Order / GST Invoice Modal */}
      <Modal
        open={Boolean(docModalMode)}
        onClose={() => setDocModalMode(null)}
        title={docModalMode === 'order' ? 'Create Sales Order' : 'Create GST Tax Invoice'}
        subtitle={
          docModalMode === 'order'
            ? 'Save confirmed customer order for later conversion to GST Invoice.'
            : 'Finalizing automatically deducts finished goods stock, calculates CGST/SGST or IGST, and creates receivables.'
        }
        width="max-w-4xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDocModalMode(null)}>Cancel</Button>
            <Button variant="accent" type="submit" form="sales-doc-form">
              {docModalMode === 'order' ? 'Save Sales Order' : 'Finalize & Open Invoice'}
            </Button>
          </>
        }
      >
        <form id="sales-doc-form" onSubmit={handleSaveDoc} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label="Customer" required className="sm:col-span-2">
              <select className={selectClass} value={docForm.customerId} onChange={(e) => setDocForm({ ...docForm, customerId: e.target.value })}>
                {db.customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.state})</option>
                ))}
              </select>
            </Field>
            <Field label="Date" required>
              <input type="date" className={inputClass} value={docForm.date} onChange={(e) => setDocForm({ ...docForm, date: e.target.value })} />
            </Field>
            <Field label={docModalMode === 'order' ? 'Delivery Date' : 'Due Date'}>
              <input type="date" className={inputClass} value={docForm.dueDate} onChange={(e) => setDocForm({ ...docForm, dueDate: e.target.value })} />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] border border-[#E2E7EE] rounded-md px-3.5 py-2 text-xs">
            <div className="flex items-center gap-4">
              <span className="text-slate-600">
                Supply Type:{' '}
                <strong className="text-[#0F1E36]">
                  {docCalc.isInterState ? `Inter-State IGST (${selectedCustomer?.state})` : `Intra-State CGST + SGST (${selectedCustomer?.state})`}
                </strong>
              </span>
              <span className="text-slate-500 font-mono hidden sm:inline">GSTIN: {selectedCustomer?.gstin || 'Unregistered'}</span>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-[#0F1E36]">
              <input type="checkbox" checked={docForm.taxInclusive} onChange={(e) => setDocForm({ ...docForm, taxInclusive: e.target.checked })} className="rounded border-slate-300 text-[#2F6F5E] focus:ring-[#2F6F5E]" />
              Rates are GST Inclusive
            </label>
          </div>

          <div className="border border-[#E2E7EE] rounded-lg overflow-hidden">
            <table className="w-full text-[13.5px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E7EE]">
                <tr>
                  <th className="px-3 py-2 text-left">Finished Product</th>
                  <th className="px-2 py-2 text-right w-20">Qty (Pkt)</th>
                  <th className="px-2 py-2 text-right w-24">Rate (₹)</th>
                  <th className="px-2 py-2 text-right w-18">Disc %</th>
                  <th className="px-2 py-2 text-right w-18">GST %</th>
                  <th className="px-3 py-2 text-right w-26">Total</th>
                  <th className="w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {docForm.items.map((it, idx) => {
                  const calcLine = docCalc.items[idx] || {};
                  const overStock = docModalMode === 'invoice' && Number(it.qty) > Number(calcLine.availStock || 0);
                  return (
                    <tr key={idx}>
                      <td className="px-2 py-2">
                        <select className={selectClass} value={it.productId} onChange={(e) => handleProductChange(idx, e.target.value)}>
                          {db.finishedProducts.map((p) => (
                            <option key={p.id} value={p.id}>{p.name} (Stock: {p.packedStock} {p.packUnit})</option>
                          ))}
                        </select>
                        {overStock && <p className="text-[12px] text-red-600 mt-0.5">Exceeds packed stock ({calcLine.availStock})</p>}
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" min="1" className={`${inputClass} text-right`} value={it.qty} onChange={(e) => setDocForm((prev) => ({ ...prev, items: prev.items.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l)) }))} />
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" step="0.01" min="0" className={`${inputClass} text-right`} value={it.rate} onChange={(e) => setDocForm((prev) => ({ ...prev, items: prev.items.map((l, i) => (i === idx ? { ...l, rate: e.target.value } : l)) }))} />
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" step="0.1" min="0" max="100" className={`${inputClass} text-right`} value={it.discountPct} onChange={(e) => setDocForm((prev) => ({ ...prev, items: prev.items.map((l, i) => (i === idx ? { ...l, discountPct: e.target.value } : l)) }))} />
                      </td>
                      <td className="px-2 py-2">
                        <select className={selectClass} value={it.gstRate} onChange={(e) => setDocForm((prev) => ({ ...prev, items: prev.items.map((l, i) => (i === idx ? { ...l, gstRate: Number(e.target.value) } : l)) }))}>
                          {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(calcLine.lineTotal || 0)}</td>
                      <td className="px-1 py-2 text-center">
                        {docForm.items.length > 1 && (
                          <button type="button" onClick={() => setDocForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="px-3 py-2 bg-[#FAFBFD] border-t border-[#E2E7EE]">
              <Button variant="secondary" size="sm" onClick={() => setDocForm((prev) => ({ ...prev, items: [...prev.items, { productId: defaultProduct?.id || '', qty: 10, rate: defaultProduct?.sellingPrice || 0, discountPct: 0, gstRate: defaultProduct?.gstRate ?? 12 }] }))}>
                <Plus className="w-3.5 h-3.5" /> Add Product
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Order / PO Ref">
                <input className={inputClass} value={docForm.orderRef} onChange={(e) => setDocForm({ ...docForm, orderRef: e.target.value })} placeholder="Optional" />
              </Field>
              {docModalMode === 'invoice' && (
                <Field label="Paid Now (₹)">
                  <input type="number" step="0.01" min="0" className={inputClass} value={docForm.paidAmount} onChange={(e) => setDocForm({ ...docForm, paidAmount: e.target.value })} />
                </Field>
              )}
              {docModalMode === 'invoice' && (
                <Field label="Payment Mode">
                  <select className={selectClass} value={docForm.paymentMode} onChange={(e) => setDocForm({ ...docForm, paymentMode: e.target.value })}>
                    {['UPI', 'NEFT', 'RTGS', 'Cash', 'Cheque'].map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Notes" className={docModalMode === 'invoice' ? '' : 'col-span-2'}>
                <input className={inputClass} value={docForm.notes} onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })} placeholder="Transport / remarks" />
              </Field>
            </div>

            <div className="bg-[#F8FAFC] border border-[#E2E7EE] rounded-lg p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between"><span className="text-slate-600">Sub Total</span><span className="tabular-nums">{formatINR(docCalc.subTotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">Discount</span><span className="tabular-nums">-{formatINR(docCalc.totalDiscount)}</span></div>
              <div className="flex justify-between font-medium"><span className="text-slate-700">Taxable Value</span><span className="tabular-nums">{formatINR(docCalc.taxableTotal)}</span></div>
              {docCalc.isInterState ? (
                <div className="flex justify-between"><span className="text-slate-600">IGST</span><span className="tabular-nums">{formatINR(docCalc.igstTotal)}</span></div>
              ) : (
                <>
                  <div className="flex justify-between"><span className="text-slate-600">CGST</span><span className="tabular-nums">{formatINR(docCalc.cgstTotal)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">SGST</span><span className="tabular-nums">{formatINR(docCalc.sgstTotal)}</span></div>
                </>
              )}
              <div className="flex justify-between"><span className="text-slate-600">Round Off</span><span className="tabular-nums">{formatINR(docCalc.roundOff)}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-[#0F1E36]">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatINR(docCalc.grandTotal)}</span>
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* Sales Return Modal */}
      <Modal
        open={retOpen}
        onClose={() => setRetOpen(false)}
        title="Process Sales Return"
        subtitle="Automatically generates a Credit Note and restocks items marked Good condition."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRetOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="sales-ret-form">Process Return &amp; Credit Note</Button>
          </>
        }
      >
        <form
          id="sales-ret-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (createSalesReturn(retForm)) setRetOpen(false);
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <Field label="Against Invoice" required>
            <select className={selectClass} value={retForm.invoiceId} onChange={(e) => setRetForm({ ...retForm, invoiceId: e.target.value })}>
              {db.salesInvoices.filter((i) => i.status !== 'Cancelled').map((i) => (
                <option key={i.id} value={i.id}>{i.number} — {i.customerName}</option>
              ))}
            </select>
          </Field>
          <Field label="Date" required>
            <input type="date" className={inputClass} value={retForm.date} onChange={(e) => setRetForm({ ...retForm, date: e.target.value })} />
          </Field>
          <Field label="Product" required className="sm:col-span-2">
            <select
              className={selectClass}
              value={retForm.productId}
              onChange={(e) => {
                const fp = db.finishedProducts.find((p) => p.id === e.target.value);
                setRetForm({ ...retForm, productId: e.target.value, rate: fp?.sellingPrice || 0, gstRate: fp?.gstRate ?? 12 });
              }}
            >
              {db.finishedProducts.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.packUnit})</option>)}
            </select>
          </Field>
          <Field label="Qty Returned" required>
            <input type="number" min="1" className={inputClass} value={retForm.qty} onChange={(e) => setRetForm({ ...retForm, qty: Number(e.target.value) })} />
          </Field>
          <Field label="Product Condition">
            <select className={selectClass} value={retForm.condition} onChange={(e) => setRetForm({ ...retForm, condition: e.target.value })}>
              <option value="Good">Good (Restock to Finished Goods)</option>
              <option value="Damaged">Damaged (Write-off / No Restock)</option>
            </select>
          </Field>
          <Field label="Reason" className="sm:col-span-2">
            <textarea rows={2} className={inputClass} value={retForm.reason} onChange={(e) => setRetForm({ ...retForm, reason: e.target.value })} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
