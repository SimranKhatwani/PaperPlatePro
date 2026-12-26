import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Ban, Eye, IndianRupee } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { DataTable } from '../ui/DataTable.jsx';
import { calculateDocumentTotals, formatDate, formatINR, formatQty, round2, todayISO } from '../../utils/calculations.js';

export function PurchasesPage() {
  const { db, createPurchase, cancelPurchase, createPurchaseReturn, recordSupplierPayment, askConfirm, toast } = useErp();
  const [tab, setTab] = useState('entries');
  const [newPurOpen, setNewPurOpen] = useState(false);
  const [newRetOpen, setNewRetOpen] = useState(false);
  const [viewPur, setViewPur] = useState(null);
  const [payPur, setPayPur] = useState(null);

  const [purForm, setPurForm] = useState({
    supplierId: db.suppliers[0]?.id || '',
    date: todayISO(),
    billRef: '',
    paidAmount: 0,
    paymentMode: 'NEFT',
    notes: '',
    items: [{ itemId: db.rawMaterials[0]?.id || '', qty: 100, rate: db.rawMaterials[0]?.avgRate || 0, discountPct: 0, gstRate: 12 }],
  });

  const [retForm, setRetForm] = useState({
    date: todayISO(),
    supplierId: db.suppliers[0]?.id || '',
    purchaseId: '',
    itemId: db.rawMaterials[0]?.id || '',
    qty: 10,
    rate: db.rawMaterials[0]?.avgRate || 0,
    gstRate: 12,
    condition: 'Damaged',
    reason: '',
  });

  const [payForm, setPayForm] = useState({ date: todayISO(), amount: 0, mode: 'NEFT', reference: '', notes: '' });

  const selectedSupplier = db.suppliers.find((s) => s.id === purForm.supplierId);
  const purCalc = useMemo(() => {
    const hydrated = purForm.items.map((it) => {
      const rm = db.rawMaterials.find((m) => m.id === it.itemId);
      return {
        ...it,
        itemName: rm?.name || '',
        hsn: rm?.hsn || '4811',
        unit: rm?.unit || 'Kg',
      };
    });
    return calculateDocumentTotals(hydrated, selectedSupplier?.state || db.business.state, db.business.state, false);
  }, [purForm.items, selectedSupplier, db.rawMaterials, db.business.state]);

  const handleMaterialChange = (idx, itemId) => {
    const rm = db.rawMaterials.find((m) => m.id === itemId);
    setPurForm((prev) => ({
      ...prev,
      items: prev.items.map((line, i) =>
        i === idx ? { ...line, itemId, rate: rm?.avgRate || 0, gstRate: rm?.gstRate ?? 12 } : line
      ),
    }));
  };

  const handleSavePurchase = (e) => {
    e.preventDefault();
    if (!purForm.supplierId) return toast('Select a supplier.', 'error');
    const valid = purCalc.items.filter((it) => it.itemId && Number(it.qty) > 0);
    if (valid.length === 0) return toast('Add at least one valid line item.', 'error');
    createPurchase({
      supplierId: purForm.supplierId,
      date: purForm.date,
      billRef: purForm.billRef,
      paidAmount: Number(purForm.paidAmount || 0),
      paymentMode: purForm.paymentMode,
      notes: purForm.notes,
      items: valid,
      status: 'Confirmed',
    });
    setNewPurOpen(false);
    setPurForm({
      supplierId: db.suppliers[0]?.id || '',
      date: todayISO(),
      billRef: '',
      paidAmount: 0,
      paymentMode: 'NEFT',
      notes: '',
      items: [{ itemId: db.rawMaterials[0]?.id || '', qty: 100, rate: db.rawMaterials[0]?.avgRate || 0, discountPct: 0, gstRate: 12 }],
    });
  };

  const handleSaveReturn = (e) => {
    e.preventDefault();
    if (createPurchaseReturn(retForm)) {
      setNewRetOpen(false);
    }
  };

  const handlePaySubmit = (e) => {
    e.preventDefault();
    if (!payPur) return;
    if (
      recordSupplierPayment({
        supplierId: payPur.supplierId,
        purchaseId: payPur.id,
        date: payForm.date,
        amount: payForm.amount,
        mode: payForm.mode,
        reference: payForm.reference,
        notes: payForm.notes,
      })
    ) {
      setPayPur(null);
    }
  };

  const tabs = [
    { id: 'entries', label: 'Purchase Entries', count: db.purchases.length },
    { id: 'returns', label: 'Purchase Returns', count: db.purchaseReturns.length },
    { id: 'bills', label: 'Supplier Bills', count: db.purchases.filter((p) => p.status !== 'Cancelled').length },
    { id: 'payments', label: 'Payment Tracking', count: db.supplierPayments.length },
  ];

  const getPurchaseStatus = (p) => {
    if (p.status === 'Cancelled') return 'Cancelled';
    const due = round2(Number(p.grandTotal) - Number(p.paidAmount || 0));
    if (due <= 0) return 'Paid';
    if (Number(p.paidAmount || 0) > 0) return 'Partially Paid';
    return 'Unpaid';
  };

  const purchaseCols = [
    { key: 'number', label: 'Purchase No.', cellClassName: 'font-mono text-[12.5px] font-semibold text-[#0F1E36]' },
    { key: 'date', label: 'Date', render: (r) => <span className="tabular-nums">{formatDate(r.date)}</span> },
    { key: 'supplierName', label: 'Supplier', render: (r) => (<div><p className="font-medium text-[#0F1E36]">{r.supplierName}</p><p className="text-[12.5px] text-slate-500">{r.supplierState} &middot; {r.isInterState ? 'IGST' : 'CGST+SGST'}</p></div>) },
    { key: 'taxableTotal', label: 'Taxable', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.taxableTotal)}</span> },
    { key: 'taxTotal', label: 'GST', align: 'right', render: (r) => <span className="tabular-nums text-slate-600">{formatINR(r.taxTotal)}</span> },
    { key: 'grandTotal', label: 'Total', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#0F1E36]">{formatINR(r.grandTotal)}</span> },
    { key: 'due', label: 'Payable Due', align: 'right', sortValue: (r) => Math.max(0, r.grandTotal - (r.paidAmount || 0)), render: (r) => { const d = r.status === 'Cancelled' ? 0 : Math.max(0, round2(r.grandTotal - (r.paidAmount || 0))); return <span className={`tabular-nums font-medium ${d > 0 ? 'text-amber-700' : 'text-slate-500'}`}>{formatINR(d)}</span>; } },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={getPurchaseStatus(r)} /> },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => {
        const due = Math.max(0, round2(r.grandTotal - (r.paidAmount || 0)));
        return (
          <div className="flex items-center justify-end gap-1">
            <button type="button" onClick={() => setViewPur(r)} className="p-1.5 rounded text-slate-500 hover:text-[#0F1E36] hover:bg-slate-100 cursor-pointer" title="View Bill">
              <Eye className="w-3.5 h-3.5" />
            </button>
            {r.status !== 'Cancelled' && due > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPayPur(r);
                  setPayForm({ date: todayISO(), amount: due, mode: 'NEFT', reference: '', notes: '' });
                }}
                className="p-1.5 rounded text-[#2F6F5E] hover:bg-[#F2F7F5] cursor-pointer"
                title="Record Payment"
              >
                <IndianRupee className="w-3.5 h-3.5" />
              </button>
            )}
            {r.status !== 'Cancelled' && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await askConfirm({
                    title: `Cancel Purchase ${r.number}?`,
                    message: 'Stock received under this bill will be reversed from inventory if sufficient stock remains.',
                    confirmLabel: 'Cancel & Reverse',
                    danger: true,
                  });
                  if (ok) cancelPurchase(r.id);
                }}
                className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                title="Cancel & Reverse"
              >
                <Ban className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const returnCols = [
    { key: 'number', label: 'Return No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    { key: 'supplierName', label: 'Supplier' },
    { key: 'purchaseNo', label: 'Bill Ref', cellClassName: 'font-mono text-[12.5px]' },
    { key: 'itemName', label: 'Material' },
    { key: 'qty', label: 'Qty', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.qty, r.unit)}</span> },
    { key: 'condition', label: 'Condition', render: (r) => <StatusText status={r.condition} /> },
    { key: 'total', label: 'Total Credit', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatINR(r.total)}</span> },
  ];

  const paymentCols = [
    { key: 'paymentNo', label: 'Payment No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    { key: 'supplierName', label: 'Supplier' },
    { key: 'purchaseNo', label: 'Bill Ref', cellClassName: 'font-mono text-[12.5px]' },
    { key: 'mode', label: 'Mode' },
    { key: 'reference', label: 'Reference', cellClassName: 'font-mono text-[12.5px]' },
    { key: 'amount', label: 'Amount Paid', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#1E5E4B]">{formatINR(r.amount)}</span> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchases"
        subtitle="Record raw material & packaging purchases, supplier bills, returns, and outgoing payments."
        actions={
          <>
            <Button variant="secondary" onClick={() => setNewRetOpen(true)}>
              Purchase Return
            </Button>
            <Button variant="primary" onClick={() => setNewPurOpen(true)}>
              <Plus className="w-4 h-4" />
              New Purchase
            </Button>
          </>
        }
      />

      <SectionTabs tabs={tabs} active={tab} onChange={setTab} />

      {(tab === 'entries' || tab === 'bills') && (
        <DataTable
          columns={purchaseCols}
          data={tab === 'bills' ? db.purchases.filter((p) => p.status !== 'Cancelled') : db.purchases}
          searchKeys={['number', 'supplierName', 'billRef']}
          searchPlaceholder="Search purchase no. or supplier..."
          filters={[
            {
              key: 'status',
              label: 'Payment Status',
              options: [
                { value: 'Paid', label: 'Paid' },
                { value: 'Partially Paid', label: 'Partially Paid' },
                { value: 'Unpaid', label: 'Unpaid' },
                { value: 'Cancelled', label: 'Cancelled' },
              ],
              match: (r, v) => getPurchaseStatus(r) === v,
            },
          ]}
        />
      )}

      {tab === 'returns' && (
        <DataTable
          columns={returnCols}
          data={db.purchaseReturns}
          searchKeys={['number', 'supplierName', 'itemName', 'purchaseNo']}
          searchPlaceholder="Search purchase returns..."
        />
      )}

      {tab === 'payments' && (
        <DataTable
          columns={paymentCols}
          data={db.supplierPayments}
          searchKeys={['paymentNo', 'supplierName', 'purchaseNo', 'reference']}
          searchPlaceholder="Search supplier payments..."
        />
      )}

      {/* New Purchase Modal */}
      <Modal
        open={newPurOpen}
        onClose={() => setNewPurOpen(false)}
        title="Create Purchase Entry"
        subtitle="Confirming increases inventory, updates supplier payable, and posts to the Stock Ledger."
        width="max-w-4xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewPurOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="new-purchase-form">Confirm Purchase</Button>
          </>
        }
      >
        <form id="new-purchase-form" onSubmit={handleSavePurchase} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Supplier" required>
              <select className={selectClass} value={purForm.supplierId} onChange={(e) => setPurForm({ ...purForm, supplierId: e.target.value })}>
                {db.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.state})</option>
                ))}
              </select>
            </Field>
            <Field label="Bill Date" required>
              <input type="date" className={inputClass} value={purForm.date} onChange={(e) => setPurForm({ ...purForm, date: e.target.value })} />
            </Field>
            <Field label="Supplier Invoice / Bill Ref">
              <input className={inputClass} value={purForm.billRef} onChange={(e) => setPurForm({ ...purForm, billRef: e.target.value })} placeholder="Auto if blank" />
            </Field>
          </div>

          <div className="border border-[#E2E7EE] rounded-lg overflow-hidden">
            <table className="w-full text-[13.5px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E7EE]">
                <tr>
                  <th className="px-3 py-2 text-left">Material</th>
                  <th className="px-2 py-2 text-right w-22">Qty</th>
                  <th className="px-2 py-2 text-right w-24">Rate (₹)</th>
                  <th className="px-2 py-2 text-right w-20">Disc %</th>
                  <th className="px-2 py-2 text-right w-20">GST %</th>
                  <th className="px-3 py-2 text-right w-28">Line Total</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {purForm.items.map((it, idx) => {
                  const calcLine = purCalc.items[idx] || {};
                  return (
                    <tr key={idx}>
                      <td className="px-2 py-2">
                        <select className={selectClass} value={it.itemId} onChange={(e) => handleMaterialChange(idx, e.target.value)}>
                          {db.rawMaterials.map((m) => (
                            <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" step="0.01" min="0" className={`${inputClass} text-right`} value={it.qty} onChange={(e) => setPurForm((prev) => ({ ...prev, items: prev.items.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l)) }))} />
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" step="0.01" min="0" className={`${inputClass} text-right`} value={it.rate} onChange={(e) => setPurForm((prev) => ({ ...prev, items: prev.items.map((l, i) => (i === idx ? { ...l, rate: e.target.value } : l)) }))} />
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" step="0.1" min="0" max="100" className={`${inputClass} text-right`} value={it.discountPct} onChange={(e) => setPurForm((prev) => ({ ...prev, items: prev.items.map((l, i) => (i === idx ? { ...l, discountPct: e.target.value } : l)) }))} />
                      </td>
                      <td className="px-2 py-2">
                        <select className={selectClass} value={it.gstRate} onChange={(e) => setPurForm((prev) => ({ ...prev, items: prev.items.map((l, i) => (i === idx ? { ...l, gstRate: Number(e.target.value) } : l)) }))}>
                          {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(calcLine.lineTotal || 0)}</td>
                      <td className="px-1 py-2 text-center">
                        {purForm.items.length > 1 && (
                          <button type="button" onClick={() => setPurForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer">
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
              <Button variant="secondary" size="sm" onClick={() => setPurForm((prev) => ({ ...prev, items: [...prev.items, { itemId: db.rawMaterials[0]?.id || '', qty: 50, rate: db.rawMaterials[0]?.avgRate || 0, discountPct: 0, gstRate: 12 }] }))}>
                <Plus className="w-3.5 h-3.5" /> Add Line
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Initial Payment (₹)">
                <input type="number" step="0.01" min="0" className={inputClass} value={purForm.paidAmount} onChange={(e) => setPurForm({ ...purForm, paidAmount: e.target.value })} />
              </Field>
              <Field label="Mode">
                <select className={selectClass} value={purForm.paymentMode} onChange={(e) => setPurForm({ ...purForm, paymentMode: e.target.value })}>
                  {['NEFT', 'RTGS', 'UPI', 'Cheque', 'Cash'].map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </Field>
              <Field label="Notes" className="col-span-2">
                <textarea rows={2} className={inputClass} value={purForm.notes} onChange={(e) => setPurForm({ ...purForm, notes: e.target.value })} placeholder="Transport / lot remarks..." />
              </Field>
            </div>

            <div className="bg-[#F8FAFC] border border-[#E2E7EE] rounded-lg p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between"><span className="text-slate-600">Taxable Amount</span><span className="tabular-nums font-medium">{formatINR(purCalc.taxableTotal)}</span></div>
              {purCalc.isInterState ? (
                <div className="flex justify-between"><span className="text-slate-600">IGST (Inter-State)</span><span className="tabular-nums">{formatINR(purCalc.igstTotal)}</span></div>
              ) : (
                <>
                  <div className="flex justify-between"><span className="text-slate-600">CGST</span><span className="tabular-nums">{formatINR(purCalc.cgstTotal)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-600">SGST</span><span className="tabular-nums">{formatINR(purCalc.sgstTotal)}</span></div>
                </>
              )}
              <div className="flex justify-between"><span className="text-slate-600">Round Off</span><span className="tabular-nums">{formatINR(purCalc.roundOff)}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-[#0F1E36]">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatINR(purCalc.grandTotal)}</span>
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* Purchase Return Modal */}
      <Modal
        open={newRetOpen}
        onClose={() => setNewRetOpen(false)}
        title="Record Purchase Return"
        subtitle="Deducts returned material from stock and posts a reversal entry to Stock Ledger."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewRetOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="pur-return-form">Save Return</Button>
          </>
        }
      >
        <form id="pur-return-form" onSubmit={handleSaveReturn} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Supplier" required>
            <select className={selectClass} value={retForm.supplierId} onChange={(e) => setRetForm({ ...retForm, supplierId: e.target.value })}>
              {db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Return Date" required>
            <input type="date" className={inputClass} value={retForm.date} onChange={(e) => setRetForm({ ...retForm, date: e.target.value })} />
          </Field>
          <Field label="Material" required className="sm:col-span-2">
            <select
              className={selectClass}
              value={retForm.itemId}
              onChange={(e) => {
                const rm = db.rawMaterials.find((m) => m.id === e.target.value);
                setRetForm({ ...retForm, itemId: e.target.value, rate: rm?.avgRate || 0, gstRate: rm?.gstRate ?? 12 });
              }}
            >
              {db.rawMaterials.map((m) => (
                <option key={m.id} value={m.id}>{m.name} (Avail: {m.stock} {m.unit})</option>
              ))}
            </select>
          </Field>
          <Field label="Qty Returned" required>
            <input type="number" step="0.01" min="0.01" className={inputClass} value={retForm.qty} onChange={(e) => setRetForm({ ...retForm, qty: e.target.value })} />
          </Field>
          <Field label="Rate (₹)">
            <input type="number" step="0.01" className={inputClass} value={retForm.rate} onChange={(e) => setRetForm({ ...retForm, rate: e.target.value })} />
          </Field>
          <Field label="Linked Purchase Bill">
            <select className={selectClass} value={retForm.purchaseId} onChange={(e) => setRetForm({ ...retForm, purchaseId: e.target.value })}>
              <option value="">Direct Return</option>
              {db.purchases.filter((p) => p.status !== 'Cancelled').map((p) => (
                <option key={p.id} value={p.id}>{p.number} — {p.supplierName}</option>
              ))}
            </select>
          </Field>
          <Field label="Material Condition">
            <select className={selectClass} value={retForm.condition} onChange={(e) => setRetForm({ ...retForm, condition: e.target.value })}>
              <option value="Damaged">Damaged</option>
              <option value="Defective">Defective GSM/Print</option>
              <option value="Excess">Excess Supplied</option>
            </select>
          </Field>
          <Field label="Reason" className="sm:col-span-2">
            <textarea rows={2} className={inputClass} value={retForm.reason} onChange={(e) => setRetForm({ ...retForm, reason: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* View Purchase Modal */}
      <Modal
        open={Boolean(viewPur)}
        onClose={() => setViewPur(null)}
        title={`Purchase Bill ${viewPur?.number || ''}`}
        subtitle={viewPur ? `${viewPur.supplierName} · ${formatDate(viewPur.date)}` : ''}
        footer={<Button variant="secondary" onClick={() => setViewPur(null)}>Close</Button>}
      >
        {viewPur && (
          <div className="space-y-4 text-[13.5px]">
            <table className="w-full border border-[#E2E7EE]">
              <thead className="bg-[#F8FAFC]">
                <tr>
                  <th className="px-3 py-2 text-left">Material</th>
                  <th className="px-2 py-2 text-right">Qty</th>
                  <th className="px-2 py-2 text-right">Rate</th>
                  <th className="px-2 py-2 text-right">GST</th>
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {(viewPur.items || []).map((it, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 font-medium">{it.itemName}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{it.qty} {it.unit}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatINR(it.rate)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{it.gstRate}%</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatINR(it.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end">
              <div className="w-60 space-y-1">
                <div className="flex justify-between"><span className="text-slate-500">Taxable</span><span className="tabular-nums">{formatINR(viewPur.taxableTotal)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">GST</span><span className="tabular-nums">{formatINR(viewPur.taxTotal)}</span></div>
                <div className="flex justify-between font-bold text-[#0F1E36] pt-1 border-t"><span>Grand Total</span><span className="tabular-nums">{formatINR(viewPur.grandTotal)}</span></div>
                <div className="flex justify-between text-[#1E5E4B]"><span>Paid</span><span className="tabular-nums">{formatINR(viewPur.paidAmount || 0)}</span></div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Supplier Pay Modal */}
      <Modal
        open={Boolean(payPur)}
        onClose={() => setPayPur(null)}
        title={`Pay Supplier — ${payPur?.number || ''}`}
        subtitle={payPur ? `Balance due: ${formatINR(Math.max(0, payPur.grandTotal - (payPur.paidAmount || 0)))}` : ''}
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayPur(null)}>Cancel</Button>
            <Button variant="accent" type="submit" form="quick-sup-pay">Record Payment</Button>
          </>
        }
      >
        <form id="quick-sup-pay" onSubmit={handlePaySubmit} className="space-y-3">
          <Field label="Payment Date" required>
            <input type="date" className={inputClass} value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} />
          </Field>
          <Field label="Amount (₹)" required>
            <input type="number" step="0.01" min="0.01" className={inputClass} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
          </Field>
          <Field label="Mode">
            <select className={selectClass} value={payForm.mode} onChange={(e) => setPayForm({ ...payForm, mode: e.target.value })}>
              {['NEFT', 'RTGS', 'UPI', 'Cheque', 'Cash'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="UTR / Cheque Reference">
            <input className={inputClass} value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
