/**
 * @file Module 9: Returns — Create & approve multi-item sales returns (vs posted invoices)
 * and purchase returns (vs active GRNs) with live eligible-quantity validation.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { SearchableSelect } from '../ui/SearchableSelect.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { TransactionContextPanel } from '../ui/TransactionContextPanel.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

const blankItem = (locationId = '') => ({
  item_id: '',
  quantity: '',
  location_id: locationId,
  qc_passed: true,
});

export function ReturnsModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('all');
  const [rows, setRows] = useState([]);
  const [allReturns, setAllReturns] = useState([]);
  const [locations, setLocations] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [grns, setGrns] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewRet, setViewRet] = useState(null);
  const [form, setForm] = useState({
    return_type: 'SALES_RETURN',
    source_id: '',
    reason: '',
    items: [blankItem('')],
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      const listParams = { ...params };
      if (tab === 'sales') listParams.return_type = 'SALES_RETURN';
      if (tab === 'purchase') listParams.return_type = 'PURCHASE_RETURN';
      const [rRes, allRRes, lRes, invRes, grnRes, cRes] = await Promise.all([
        api.get('/returns', { params: listParams }),
        api.get('/returns', { params }).catch(() => null),
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }),
        api.get('/sales-invoices', { params }).catch(() => null),
        api.get('/grns', { params }).catch(() => null),
        api.get('/customers', { params: { limit: 100 } }).catch(() => null),
      ]);
      const filteredList = extractItems(rRes);
      setRows(filteredList);
      setAllReturns(allRRes ? extractItems(allRRes) : filteredList);
      setLocations(extractItems(lRes));
      setInvoices(extractItems(invRes).filter((i) => i.status === 'POSTED'));
      setGrns(extractItems(grnRes).filter((g) => g.status !== 'CANCELLED'));
      setCustomers(extractItems(cRes));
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

  const customerNameById = useCallback(
    (id) => customers.find((c) => c.customer_id === id)?.customer_name || id || '—',
    [customers]
  );

  const sourceLabelById = useCallback(
    (type, id) => {
      if (type === 'SALES_RETURN') {
        const inv = invoices.find((i) => i.invoice_id === id);
        if (inv) return inv.invoice_number || id;
      } else {
        const grn = grns.find((g) => g.grn_id === id);
        if (grn) return grn.grn_number || id;
      }
      return shortId(id);
    },
    [invoices, grns]
  );

  // Source document dropdown options (posted Sales Invoices or active GRNs)
  const sourceOptions = useMemo(() => {
    if (form.return_type === 'SALES_RETURN') {
      return invoices.map((inv) => {
        const itemCount = (inv.items_embedded || []).length;
        return {
          value: inv.invoice_id,
          label: `${inv.invoice_number || inv.invoice_id} — ${customerNameById(inv.customer_id)}`,
          sublabel: `${formatDate(inv.invoice_date)} · ${formatINR(inv.grand_total)} · ${itemCount} item${itemCount === 1 ? '' : 's'}`,
        };
      });
    }
    return grns.map((grn) => {
      const itemCount = (grn.received_items_embedded || []).length;
      return {
        value: grn.grn_id,
        label: `${grn.grn_number || grn.grn_id}${grn.supplier_bill_number ? ` — Bill #${grn.supplier_bill_number}` : ''}`,
        sublabel: `${formatDate(grn.received_date)} · ${formatINR(grn.bill_amount)} · ${itemCount} item${itemCount === 1 ? '' : 's'}`,
      };
    });
  }, [form.return_type, invoices, grns, customerNameById]);

  // Prior returned qty per item for the selected source document
  const priorReturnedByItem = useMemo(() => {
    const map = {};
    if (!form.source_id) return map;
    for (const r of allReturns) {
      if (r.status === 'CANCELLED') continue;
      if (r.return_type !== form.return_type || r.source_id !== form.source_id) continue;
      for (const it of r.items_embedded || []) {
        map[it.item_id] = Number(((map[it.item_id] || 0) + Number(it.quantity || 0)).toFixed(3));
      }
    }
    return map;
  }, [allReturns, form.return_type, form.source_id]);

  // Items available inside the selected Invoice or GRN
  const availableSourceItems = useMemo(() => {
    if (!form.source_id) return [];
    if (form.return_type === 'SALES_RETURN') {
      const inv = invoices.find((i) => i.invoice_id === form.source_id);
      return (inv?.items_embedded || []).map((it) => {
        const origQty = Number(it.quantity || 0);
        const already = Number(priorReturnedByItem[it.product_id] || 0);
        const eligible = Math.max(0, Number((origQty - already).toFixed(3)));
        return {
          item_id: it.product_id,
          name: it.product_name || it.product_id,
          origQty,
          alreadyReturned: already,
          eligibleQty: eligible,
          unitPrice: Number(it.unit_price || 0),
          location_id: locations[0]?.location_id || '',
        };
      });
    }
    const grn = grns.find((g) => g.grn_id === form.source_id);
    return (grn?.received_items_embedded || []).map((it) => {
      const origQty = Number(it.received_qty || 0);
      const already = Number(priorReturnedByItem[it.material_id] || 0);
      const eligible = Math.max(0, Number((origQty - already).toFixed(3)));
      return {
        item_id: it.material_id,
        name: it.material_name || it.material_id,
        origQty,
        alreadyReturned: already,
        eligibleQty: eligible,
        unitPrice: Number(it.unit_price || 0),
        location_id: it.location_id || locations[0]?.location_id || '',
      };
    });
  }, [form.return_type, form.source_id, invoices, grns, priorReturnedByItem, locations]);

  const itemOptions = useMemo(
    () =>
      availableSourceItems.map((it) => ({
        value: it.item_id,
        label: it.name,
        sublabel: `Eligible: ${it.eligibleQty} (of ${it.origQty})${it.unitPrice > 0 ? ` · ${formatINR(it.unitPrice)}` : ''}`,
      })),
    [availableSourceItems]
  );

  const openCreateModal = () => {
    setForm({
      return_type: tab === 'purchase' ? 'PURCHASE_RETURN' : 'SALES_RETURN',
      source_id: '',
      reason: '',
      items: [blankItem(locations[0]?.location_id || '')],
    });
    setCreateOpen(true);
  };

  const handleSourceChange = (sourceId) => {
    let defaultItems = [blankItem(locations[0]?.location_id || '')];
    if (sourceId) {
      const doc =
        form.return_type === 'SALES_RETURN'
          ? invoices.find((i) => i.invoice_id === sourceId)
          : grns.find((g) => g.grn_id === sourceId);
      const lines =
        form.return_type === 'SALES_RETURN'
          ? (doc?.items_embedded || [])
          : (doc?.received_items_embedded || []);
      if (lines.length === 1) {
        const first = lines[0];
        const firstId = form.return_type === 'SALES_RETURN' ? first.product_id : first.material_id;
        defaultItems = [
          {
            item_id: firstId || '',
            quantity: '',
            location_id: first.location_id || locations[0]?.location_id || '',
            qc_passed: true,
          },
        ];
      }
    }
    setForm((prev) => ({ ...prev, source_id: sourceId, items: defaultItems }));
  };

  const updateItemRow = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }));
  };

  const addItemRow = () => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, blankItem(locations[0]?.location_id || '')],
    }));
  };

  const removeItemRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== idx) : prev.items,
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.source_id) {
      toast(`Please select a ${form.return_type === 'SALES_RETURN' ? 'Sales Invoice' : 'GRN'}.`, 'error');
      return;
    }
    const validItems = form.items.filter((it) => it.item_id && Number(it.quantity) > 0);
    if (validItems.length === 0) {
      toast('Please select at least one item and enter a valid return quantity.', 'error');
      return;
    }
    for (const it of validItems) {
      const meta = availableSourceItems.find((s) => s.item_id === it.item_id);
      if (meta && Number(it.quantity) > meta.eligibleQty + 0.001) {
        toast(`Return quantity for ${meta.name} (${it.quantity}) exceeds eligible quantity (${meta.eligibleQty}).`, 'error');
        return;
      }
    }
    setSaving(true);
    try {
      await api.post('/returns', {
        branch_id: activeBranchId,
        return_type: form.return_type,
        source_id: form.source_id,
        reason: form.reason,
        items_embedded: validItems.map((it) => ({
          item_id: it.item_id,
          quantity: Number(it.quantity),
          location_id: it.location_id || undefined,
          qc_passed: form.return_type === 'SALES_RETURN' ? Boolean(it.qc_passed) : true,
        })),
      });
      toast('Return created.');
      setCreateOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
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

  const getReturnGstBreakdown = useCallback(
    (ret) => {
      const exGst = Number(ret?.total_amount || 0);
      if (!ret || ret.return_type !== 'SALES_RETURN') {
        return { exGst, gst: 0, grandTotal: exGst };
      }
      const srcInv = invoices.find((i) => i.invoice_id === ret.source_id);
      if (!srcInv) return { exGst, gst: 0, grandTotal: exGst };
      const invTaxable = Number(srcInv.taxable_amount || 0);
      const invGst = Number(srcInv.cgst || 0) + Number(srcInv.sgst || 0) + Number(srcInv.igst || 0);
      const fallbackRatio = invTaxable > 0 ? invGst / invTaxable : 0;
      let gst = 0;
      for (const ri of ret.items_embedded || []) {
        const lineTotal = Number(ri.line_total || Number(ri.quantity || 0) * Number(ri.unit_price || 0));
        const invLine = (srcInv.items_embedded || []).find((li) => li.product_id === ri.item_id);
        const lineRate = invLine ? Number(invLine.gst_rate || 0) / 100 : fallbackRatio;
        gst += lineTotal * lineRate;
      }
      gst = Number(gst.toFixed(2));
      return { exGst, gst, grandTotal: Number((exGst + gst).toFixed(2)) };
    },
    [invoices]
  );

  const columns = [
    { key: 'return_number', label: 'Return #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.return_id}>{shortId(r.return_id, r.return_number)}</span> },
    { key: 'return_date', label: 'Date', render: (r) => formatDate(r.return_date) },
    { key: 'return_type', label: 'Type' },
    { key: 'source_id', label: 'Source Doc', render: (r) => <span className="font-mono text-[12.5px] text-slate-700" title={r.source_id}>{sourceLabelById(r.return_type, r.source_id)}</span> },
    { key: 'total_amount', label: 'Amount', render: (r) => <span className="tabular-nums font-semibold text-[#0F1E36]">{formatINR(getReturnGstBreakdown(r).grandTotal)}</span> },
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

  const hasOverLimit = form.items.some((it) => {
    if (!it.item_id || !it.quantity) return false;
    const meta = availableSourceItems.find((s) => s.item_id === it.item_id);
    return meta && Number(it.quantity) > meta.eligibleQty + 0.001;
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Returns"
        subtitle="Sales returns (vs tax invoices) and purchase returns (vs GRNs)."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {can('returns:create') && <Button variant="primary" size="sm" onClick={openCreateModal}><Plus className="w-3.5 h-3.5" /> New Return</Button>}
          </div>
        }
      />
      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'all', label: 'All Returns' }, { id: 'sales', label: 'Sales Returns' }, { id: 'purchase', label: 'Purchase Returns' }]} />
      <LiveTable columns={columns} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Return" width="max-w-2xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Return Type">
              <select
                className={selectClass}
                value={form.return_type}
                onChange={(e) =>
                  setForm({
                    return_type: e.target.value,
                    source_id: '',
                    reason: form.reason,
                    items: [blankItem(locations[0]?.location_id || '')],
                  })
                }
              >
                <option value="SALES_RETURN">SALES_RETURN (vs Invoice)</option>
                <option value="PURCHASE_RETURN">PURCHASE_RETURN (vs GRN)</option>
              </select>
            </Field>
            <Field label={form.return_type === 'SALES_RETURN' ? 'Select Invoice' : 'Select GRN'} required>
              <SearchableSelect
                options={sourceOptions}
                value={form.source_id}
                onChange={handleSourceChange}
                placeholder={
                  form.return_type === 'SALES_RETURN'
                    ? 'Choose posted invoice...'
                    : 'Choose active GRN...'
                }
                searchPlaceholder={
                  form.return_type === 'SALES_RETURN'
                    ? 'Search invoice # or customer...'
                    : 'Search GRN # or bill #...'
                }
                emptyText={
                  form.return_type === 'SALES_RETURN'
                    ? 'No posted invoices found'
                    : 'No active GRNs found'
                }
              />
            </Field>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-600">
                Items to Return ({form.items.length})
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={addItemRow}
                disabled={!form.source_id || availableSourceItems.length <= 1}
              >
                <Plus className="w-3.5 h-3.5" /> Add Item
              </Button>
            </div>

            {!form.source_id && (
              <p className="text-[12px] text-slate-500 bg-[#F7FAF9] border border-[#DCE5E1] rounded-lg px-3 py-2">
                Select {form.return_type === 'SALES_RETURN' ? 'an invoice' : 'a GRN'} above to load its items.
              </p>
            )}

            {form.items.map((it, idx) => {
              const meta = availableSourceItems.find((s) => s.item_id === it.item_id);
              const enteredQty = Number(it.quantity || 0);
              const exceeds = meta && enteredQty > meta.eligibleQty + 0.001;
              return (
                <div key={idx} className="p-3 rounded-xl bg-[#F7FAF9] border border-[#DCE5E1] space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-5">
                        <Field label="Item (from selected doc)" required>
                          <SearchableSelect
                            options={itemOptions}
                            value={it.item_id}
                            disabled={!form.source_id}
                            onChange={(val) => {
                              const picked = availableSourceItems.find((s) => s.item_id === val);
                              updateItemRow(idx, {
                                item_id: val,
                                location_id: picked?.location_id || it.location_id || locations[0]?.location_id || '',
                                quantity: it.quantity || (picked?.eligibleQty > 0 ? '' : '0'),
                              });
                            }}
                            placeholder={form.source_id ? 'Select item...' : 'Select doc first'}
                            searchPlaceholder="Search item..."
                            emptyText="No items on selected doc"
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-3">
                        <Field
                          label="Quantity"
                          required
                          hint={meta ? `Max: ${meta.eligibleQty}` : undefined}
                        >
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            max={meta ? meta.eligibleQty : undefined}
                            required
                            disabled={!it.item_id}
                            className={`${inputClass} ${exceeds ? 'border-red-400 focus:ring-red-200' : ''}`}
                            value={it.quantity}
                            onChange={(e) => updateItemRow(idx, { quantity: e.target.value })}
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-4">
                        <Field label="Stock Location">
                          <select
                            className={selectClass}
                            value={it.location_id}
                            onChange={(e) => updateItemRow(idx, { location_id: e.target.value })}
                          >
                            {locations.map((l) => (
                              <option key={l.location_id} value={l.location_id}>
                                {l.location_name}
                              </option>
                            ))}
                          </select>
                        </Field>
                      </div>
                    </div>
                    {form.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItemRow(idx)}
                        title="Remove item"
                        className="mt-6 w-8 h-8 rounded-lg inline-flex items-center justify-center text-red-500 hover:bg-red-50 border border-transparent hover:border-red-200 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {exceeds && (
                    <p className="text-[11.5px] font-semibold text-red-600">
                      Quantity ({enteredQty}) exceeds eligible quantity ({meta.eligibleQty} of {meta.origQty}).
                    </p>
                  )}
                  {form.return_type === 'SALES_RETURN' && (
                    <label className="flex items-center gap-2 text-[12.5px] text-slate-700">
                      <input
                        type="checkbox"
                        checked={it.qc_passed}
                        onChange={(e) => updateItemRow(idx, { qc_passed: e.target.checked })}
                      />
                      QC Passed (restock to inventory)
                    </label>
                  )}
                </div>
              );
            })}
          </div>

          <Field label="Reason" required>
            <input className={inputClass} required placeholder="e.g. Damaged goods, wrong size, excess qty" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={saving || hasOverLimit}>
              {saving ? 'Creating...' : 'Create Return'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewRet)} onClose={() => setViewRet(null)} title={`Return — ${viewRet ? shortId(viewRet.return_id, viewRet.return_number) : ''}`} width="max-w-xl">
        {viewRet && (() => {
          const breakdown = getReturnGstBreakdown(viewRet);
          return (
            <div className="space-y-4">
              <TransactionContextPanel entityType="return" entityId={viewRet.return_id} currentKey="RET" />
              <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Type</p><p className="font-bold text-[#0F1E36] mt-0.5">{viewRet.return_type}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewRet.status} /></div></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Source Doc</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{sourceLabelById(viewRet.return_type, viewRet.source_id)}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Amount {breakdown.gst > 0 ? '(Incl. GST)' : ''}</p><p className="font-extrabold text-[#0F1E36] mt-0.5 tabular-nums">{formatINR(breakdown.grandTotal)}</p></div>
                <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Reason</p><p className="text-slate-700 mt-0.5">{viewRet.reason || '—'}</p></div>
              </div>
              {(viewRet.items_embedded || []).length > 0 && (
                <div className="border border-[#DCE5E1] rounded-xl overflow-hidden">
                  <table className="w-full text-left text-[12.5px]">
                    <thead className="bg-[#F6F9F8] border-b border-[#DCE5E1]">
                      <tr>
                        <th className="px-3 py-2 font-bold text-slate-500 uppercase text-[11px]">Item</th>
                        <th className="px-3 py-2 font-bold text-slate-500 uppercase text-[11px] text-right">Qty</th>
                        <th className="px-3 py-2 font-bold text-slate-500 uppercase text-[11px] text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {viewRet.items_embedded.map((it, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-semibold text-[#0F1E36]">{it.item_name || it.item_id}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{it.quantity}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(it.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {breakdown.gst > 0 && (
                    <div className="px-3 py-2.5 bg-[#F8FBFA] border-t border-[#DCE5E1] text-[12px] space-y-1">
                      <div className="flex justify-between text-slate-600"><span>Taxable Value (ex-GST)</span><span className="tabular-nums">{formatINR(breakdown.exGst)}</span></div>
                      <div className="flex justify-between text-slate-600"><span>GST Reversed</span><span className="tabular-nums">{formatINR(breakdown.gst)}</span></div>
                      <div className="flex justify-between pt-1 border-t border-[#DCE5E1] font-extrabold text-[#174236] text-[13px]"><span>Total Return Amount</span><span className="tabular-nums">{formatINR(breakdown.grandTotal)}</span></div>
                    </div>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2">
                {viewRet.status === 'DRAFT' && can('returns:approve') && (
                  <Button size="sm" variant="primary" onClick={() => { setViewRet(null); approveReturn(viewRet.return_id); }}>Approve</Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setViewRet(null)}>Close</Button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
