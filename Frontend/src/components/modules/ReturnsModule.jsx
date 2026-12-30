/**
 * @file Module 9: Returns — Create & approve sales returns and purchase returns.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function ReturnsModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('all');
  const [rows, setRows] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [viewRet, setViewRet] = useState(null);
  const [form, setForm] = useState({ return_type: 'SALES_RETURN', source_id: '', item_id: '', quantity: '', location_id: '', reason: '', qc_passed: true });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'sales') params.return_type = 'SALES_RETURN';
      if (tab === 'purchase') params.return_type = 'PURCHASE_RETURN';
      const [rRes, lRes] = await Promise.all([
        api.get('/returns', { params }),
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }),
      ]);
      setRows(extractItems(rRes));
      setLocations(extractItems(lRes));
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, activeBranchId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/returns', {
        branch_id: activeBranchId,
        return_type: form.return_type,
        source_id: form.source_id.trim(),
        reason: form.reason,
        items_embedded: [{ item_id: form.item_id.trim(), quantity: Number(form.quantity), location_id: form.location_id || undefined, qc_passed: form.qc_passed }],
      });
      toast('Return created.');
      setCreateOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const approveReturn = async (id) => {
    const ok = await askConfirm({ title: 'Approve Return?', message: 'Stock ledger entries will be posted and balances updated.', confirmLabel: 'Approve' });
    if (!ok) return;
    try {
      await api.post(`/returns/${id}/approve`, {});
      toast('Return approved and stock updated.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const columns = [
    { key: 'return_number', label: 'Return #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.return_id}>{shortId(r.return_id, r.return_number)}</span> },
    { key: 'return_date', label: 'Date', render: (r) => formatDate(r.return_date) },
    { key: 'return_type', label: 'Type' },
    { key: 'source_id', label: 'Source Doc', render: (r) => <span className="font-mono text-[12.5px] text-slate-700" title={r.source_id}>{shortId(r.source_id)}</span> },
    { key: 'total_amount', label: 'Amount', render: (r) => formatINR(r.total_amount) },
    { key: 'reason', label: 'Reason' },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewRet(r)}
            className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
          </button>
          {r.status === 'DRAFT' && can('returns:approve') && (
            <button
              type="button"
              onClick={() => approveReturn(r.return_id)}
              className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
            >
              Approve
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Returns"
        subtitle="Sales returns (vs tax invoices) and purchase returns (vs GRNs)."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {can('returns:create') && <Button variant="primary" size="sm" onClick={() => { setForm({ return_type: 'SALES_RETURN', source_id: '', item_id: '', quantity: '', location_id: locations[0]?.location_id || '', reason: '', qc_passed: true }); setCreateOpen(true); }}><Plus className="w-3.5 h-3.5" /> New Return</Button>}
          </div>
        }
      />
      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'all', label: 'All Returns' }, { id: 'sales', label: 'Sales Returns' }, { id: 'purchase', label: 'Purchase Returns' }]} />
      <LiveTable columns={columns} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Return">
        <form onSubmit={handleCreate} className="space-y-3">
          <Field label="Return Type"><select className={selectClass} value={form.return_type} onChange={(e) => setForm({ ...form, return_type: e.target.value })}><option value="SALES_RETURN">SALES_RETURN (vs Invoice)</option><option value="PURCHASE_RETURN">PURCHASE_RETURN (vs GRN)</option></select></Field>
          <Field label={form.return_type === 'SALES_RETURN' ? 'Invoice ID' : 'GRN ID'} required><input className={inputClass} required value={form.source_id} onChange={(e) => setForm({ ...form, source_id: e.target.value })} /></Field>
          <Field label="Item ID (Product / Material)" required><input className={inputClass} required value={form.item_id} onChange={(e) => setForm({ ...form, item_id: e.target.value })} /></Field>
          <Field label="Quantity" required><input type="number" step="0.001" required className={inputClass} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></Field>
          <Field label="Stock Location"><select className={selectClass} value={form.location_id} onChange={(e) => setForm({ ...form, location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="Reason" required><input className={inputClass} required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
          {form.return_type === 'SALES_RETURN' && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.qc_passed} onChange={(e) => setForm({ ...form, qc_passed: e.target.checked })} /> QC Passed (restock to inventory)</label>}
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create Return</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(viewRet)} onClose={() => setViewRet(null)} title={`Return — ${viewRet ? shortId(viewRet.return_id, viewRet.return_number) : ''}`} width="max-w-lg">
        {viewRet && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Type</p><p className="font-bold text-[#0F1E36] mt-0.5">{viewRet.return_type}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewRet.status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Source Doc</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{shortId(viewRet.source_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Amount</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{formatINR(viewRet.total_amount)}</p></div>
              <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Reason</p><p className="text-slate-700 mt-0.5">{viewRet.reason || '—'}</p></div>
            </div>
            <div className="flex justify-end gap-2">
              {viewRet.status === 'DRAFT' && can('returns:approve') && (
                <Button size="sm" variant="primary" onClick={() => { setViewRet(null); approveReturn(viewRet.return_id); }}>Approve</Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setViewRet(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
