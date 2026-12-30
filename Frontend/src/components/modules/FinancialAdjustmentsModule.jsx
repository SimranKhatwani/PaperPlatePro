/**
 * @file Module 10: Financial Adjustments — Create, post & cancel credit/debit adjustments.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function FinancialAdjustmentsModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [viewAdj, setViewAdj] = useState(null);
  const [form, setForm] = useState({ adjustment_type: 'CUSTOMER_CREDIT', customer_id: '', supplier_id: '', reference_type: 'SALES_INVOICE', reference_id: '', taxable_amount: '', CGST: 0, SGST: 0, IGST: 0, reason: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [aRes, cRes, sRes] = await Promise.all([
        api.get('/financial-adjustments', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/customers', { params: { limit: 100 } }),
        api.get('/suppliers', { params: { limit: 100 } }),
      ]);
      setRows(extractItems(aRes));
      setCustomers(extractItems(cRes));
      setSuppliers(extractItems(sRes));
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId]);

  useEffect(() => {
    load();
  }, [load]);

  const isCustomer = form.adjustment_type.startsWith('CUSTOMER_');

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/financial-adjustments', {
        branch_id: activeBranchId,
        adjustment_type: form.adjustment_type,
        customer_id: isCustomer ? form.customer_id : null,
        supplier_id: !isCustomer ? form.supplier_id : null,
        reference_type: form.reference_type,
        reference_id: form.reference_id,
        taxable_amount: Number(form.taxable_amount),
        CGST: Number(form.CGST || 0),
        SGST: Number(form.SGST || 0),
        IGST: Number(form.IGST || 0),
        reason: form.reason,
      });
      toast('Financial adjustment created.');
      setCreateOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const postAdjustment = async (id) => {
    const ok = await askConfirm({ title: 'Post Adjustment?', message: 'Posted adjustments update party outstanding balances.', confirmLabel: 'Post' });
    if (!ok) return;
    try {
      await api.post(`/financial-adjustments/${id}/post`);
      toast('Adjustment posted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const cancelAdjustment = async (id) => {
    const ok = await askConfirm({ title: 'Cancel Adjustment?', message: 'Cancelled adjustments are excluded from outstanding balances.', confirmLabel: 'Cancel', danger: true });
    if (!ok) return;
    try {
      await api.post(`/financial-adjustments/${id}/cancel`);
      toast('Adjustment cancelled.', 'info');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const partyLabel = (r) => {
    if (r.customer_id) {
      const c = customers.find((x) => x.customer_id === r.customer_id);
      return c ? `${shortId(c.customer_id, c.customer_code)} — ${c.customer_name}` : shortId(r.customer_id);
    }
    if (r.supplier_id) {
      const s = suppliers.find((x) => x.supplier_id === r.supplier_id);
      return s ? `${shortId(s.supplier_id, s.supplier_code)} — ${s.supplier_name}` : shortId(r.supplier_id);
    }
    return '—';
  };

  const columns = [
    { key: 'adjustment_number', label: 'Adjustment #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.adjustment_id}>{shortId(r.adjustment_id, r.adjustment_number)}</span> },
    { key: 'adjustment_date', label: 'Date', render: (r) => formatDate(r.adjustment_date) },
    { key: 'adjustment_type', label: 'Type' },
    { key: 'party', label: 'Party', render: (r) => partyLabel(r) },
    { key: 'reference_id', label: 'Reference', render: (r) => <span className="font-mono text-[12.5px] text-slate-700" title={r.reference_id}>{shortId(r.reference_id)}</span> },
    { key: 'amount', label: 'Amount', render: (r) => formatINR(r.amount) },
    { key: 'reason', label: 'Reason' },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewAdj(r)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
          </button>
          {r.status === 'DRAFT' && can('financial_adjustments:approve') && <Button size="sm" variant="primary" onClick={() => postAdjustment(r.adjustment_id)}>Post</Button>}
          {r.status !== 'CANCELLED' && can('financial_adjustments:cancel') && <Button size="sm" variant="dangerOutline" onClick={() => cancelAdjustment(r.adjustment_id)}>Cancel</Button>}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Adjustments"
        subtitle="Customer and supplier credit/debit adjustments with GST breakdown."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {can('financial_adjustments:create') && <Button variant="primary" size="sm" onClick={() => { setForm({ adjustment_type: 'CUSTOMER_CREDIT', customer_id: customers[0]?.customer_id || '', supplier_id: suppliers[0]?.supplier_id || '', reference_type: 'SALES_INVOICE', reference_id: '', taxable_amount: '', CGST: 0, SGST: 0, IGST: 0, reason: '' }); setCreateOpen(true); }}><Plus className="w-3.5 h-3.5" /> New Adjustment</Button>}
          </div>
        }
      />
      <LiveTable columns={columns} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Financial Adjustment">
        <form onSubmit={handleCreate} className="space-y-3">
          <Field label="Type"><select className={selectClass} value={form.adjustment_type} onChange={(e) => setForm({ ...form, adjustment_type: e.target.value })}><option>CUSTOMER_CREDIT</option><option>CUSTOMER_DEBIT</option><option>SUPPLIER_CREDIT</option><option>SUPPLIER_DEBIT</option></select></Field>
          {isCustomer ? (
            <Field label="Customer" required><select className={selectClass} required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
          ) : (
            <Field label="Supplier" required><select className={selectClass} required value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>{suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>)}</select></Field>
          )}
          <Field label="Reference Type"><select className={selectClass} value={form.reference_type} onChange={(e) => setForm({ ...form, reference_type: e.target.value })}><option>SALES_INVOICE</option><option>GRN</option><option>RETURN</option><option>PAYMENT</option><option>GENERAL</option></select></Field>
          <Field label="Reference ID" required><input className={inputClass} required value={form.reference_id} onChange={(e) => setForm({ ...form, reference_id: e.target.value })} /></Field>
          <Field label="Taxable Amount" required><input type="number" step="0.01" required className={inputClass} value={form.taxable_amount} onChange={(e) => setForm({ ...form, taxable_amount: e.target.value })} /></Field>
          <Field label="Reason" required><input className={inputClass} required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(viewAdj)} onClose={() => setViewAdj(null)} title={`Adjustment — ${viewAdj ? shortId(viewAdj.adjustment_id, viewAdj.adjustment_number) : ''}`} width="max-w-lg">
        {viewAdj && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Type</p><p className="font-bold text-[#0F1E36] mt-0.5">{viewAdj.adjustment_type}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewAdj.status} /></div></div>
              <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Party</p><p className="font-semibold text-slate-700 mt-0.5">{partyLabel(viewAdj)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Reference</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{shortId(viewAdj.reference_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Total Amount</p><p className="font-extrabold text-[#17523F] mt-0.5 tabular-nums">{formatINR(viewAdj.amount)}</p></div>
              <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Reason</p><p className="text-slate-700 mt-0.5">{viewAdj.reason || '—'}</p></div>
            </div>
            <div className="flex justify-end gap-2">
              {viewAdj.status === 'DRAFT' && can('financial_adjustments:approve') && <Button size="sm" variant="primary" onClick={() => { setViewAdj(null); postAdjustment(viewAdj.adjustment_id); }}>Post</Button>}
              {viewAdj.status !== 'CANCELLED' && can('financial_adjustments:cancel') && <Button size="sm" variant="dangerOutline" onClick={() => { setViewAdj(null); cancelAdjustment(viewAdj.adjustment_id); }}>Cancel</Button>}
              <Button size="sm" variant="secondary" onClick={() => setViewAdj(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
