/**
 * @file Module 4: Quality Control (QC) — Inbound/Outbound QC creation, approval & rejection.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { TransactionContextPanel } from '../ui/TransactionContextPanel.jsx';
import { shortId } from '../../utils/formatId.js';

export function QualityControlModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('inbound');
  const [rows, setRows] = useState([]);
  const [grns, setGrns] = useState([]);
  const [productions, setProductions] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [salesOrders, setSalesOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [viewQc, setViewQc] = useState(null);
  const [approveItem, setApproveItem] = useState(null);
  const [approveSaving, setApproveSaving] = useState(false);
  const [approveForm, setApproveForm] = useState({ inspected_qty: '', passed_qty: '', rejected_qty: '0', remarks: '' });
  const [form, setForm] = useState({ qc_type: 'INBOUND', grn_id: '', production_id: '', unit: 'KG', inspected_qty: '', passed_qty: '', rejected_qty: 0, remarks: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'inbound') params.qc_type = 'INBOUND';
      if (tab === 'outbound') params.qc_type = 'OUTBOUND';
      const [qcRes, grnRes, prodRes, woRes, soRes] = await Promise.all([
        api.get('/qc-inspections', { params }),
        api.get('/grns', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/production-entries', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/work-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }).catch(() => null),
        api.get('/sales-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }).catch(() => null),
      ]);
      const items = extractItems(qcRes);
      const prods = extractItems(prodRes);
      if (tab === 'passed') {
        setRows(items.filter((i) => Number(i.passed_qty) > 0));
      } else if (tab === 'rejected') {
        const qcRejects = items
          .filter((i) => Number(i.rejected_qty) > 0)
          .map((i) => ({
            ...i,
            rejection_stage: i.qc_type === 'INBOUND' ? 'INBOUND QC' : 'OUTBOUND QC',
          }));
        const prodRejects = prods
          .filter((p) => Number(p.rejected_qty || 0) > 0)
          .map((p) => ({
            qc_id: p.production_id,
            qc_type: 'PRODUCTION',
            rejection_stage: 'PRODUCTION',
            production_id: p.production_id,
            work_order_id: p.work_order_id,
            inspected_qty: p.produced_qty,
            passed_qty: Math.max(0, Number((Number(p.produced_qty || 0) - Number(p.rejected_qty || 0)).toFixed(3))),
            rejected_qty: Number(p.rejected_qty || 0),
            remarks: p.notes || 'Rejected during manufacturing stage',
            status: 'REJECTED',
            _isProdReject: true,
          }));
        setRows([...qcRejects, ...prodRejects]);
      } else {
        setRows(items);
      }
      setGrns(extractItems(grnRes));
      setProductions(prods);
      if (woRes) setWorkOrders(extractItems(woRes));
      if (soRes) setSalesOrders(extractItems(soRes));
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
    const inspected = Number(form.inspected_qty || 0);
    const passed = Number(form.passed_qty || 0);
    const rejected = Number(form.rejected_qty || 0);

    let sourceMax = null;
    if (form.qc_type === 'INBOUND' && form.grn_id) {
      const grn = grns.find((g) => g.grn_id === form.grn_id);
      if (grn) {
        sourceMax = (grn.received_items_embedded || []).reduce((s, i) => s + Number(i.received_qty || 0), 0);
      }
    } else if (form.qc_type === 'OUTBOUND' && form.production_id) {
      const prod = productions.find((p) => p.production_id === form.production_id);
      if (prod) sourceMax = Number(prod.sent_to_qc_qty ?? prod.produced_qty ?? 0);
    }

    if (inspected <= 0) {
      toast('Inspected quantity must be greater than zero.', 'error');
      return;
    }
    if (sourceMax !== null && sourceMax > 0 && inspected > sourceMax + 0.001) {
      toast(`Inspected qty (${inspected}) cannot exceed available source quantity (${sourceMax}).`, 'error');
      return;
    }
    if (passed < 0 || rejected < 0 || passed + rejected > inspected + 0.001) {
      toast(`Passed (${passed}) + Rejected (${rejected}) cannot exceed Inspected quantity (${inspected}).`, 'error');
      return;
    }

    try {
      await api.post('/qc-inspections', {
        branch_id: activeBranchId,
        qc_type: form.qc_type,
        grn_id: form.qc_type === 'INBOUND' ? form.grn_id : null,
        production_id: form.qc_type === 'OUTBOUND' ? form.production_id : null,
        inspected_qty: Number(form.inspected_qty),
        passed_qty: Number(form.passed_qty),
        rejected_qty: Number(form.rejected_qty || 0),
        remarks: form.remarks,
      });
      toast('QC inspection recorded.');
      setCreateOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const openApproveQc = (qcRow) => {
    setApproveItem(qcRow);
    setApproveForm({
      inspected_qty: String(qcRow.inspected_qty ?? ''),
      passed_qty: String(qcRow.passed_qty ?? qcRow.inspected_qty ?? ''),
      rejected_qty: String(qcRow.rejected_qty ?? 0),
      remarks: qcRow.remarks || '',
    });
  };

  const submitApproveQc = async (e) => {
    e.preventDefault();
    if (!approveItem) return;
    const maxInsp = Number(approveItem.inspected_qty || 0);
    const insp = Number(approveForm.inspected_qty || 0);
    const passed = Number(approveForm.passed_qty || 0);
    const rejected = Number(approveForm.rejected_qty || 0);
    if (insp <= 0 || insp > maxInsp + 0.001) {
      toast(`Inspected qty must be between 0 and ${maxInsp}.`, 'error');
      return;
    }
    if (passed < 0 || rejected < 0 || passed + rejected > insp + 0.001) {
      toast(`Passed (${passed}) + Rejected (${rejected}) cannot exceed Inspected qty (${insp}).`, 'error');
      return;
    }
    setApproveSaving(true);
    try {
      await api.post(`/qc-inspections/${approveItem.qc_id}/approve`, {
        inspected_qty: insp,
        passed_qty: passed,
        rejected_qty: rejected,
        remarks: approveForm.remarks.trim(),
      });
      toast('QC inspection finalized.');
      setApproveItem(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setApproveSaving(false);
    }
  };

  const qcRefLabel = (r) => {
    if (r.grn_id) {
      const g = grns.find((x) => x.grn_id === r.grn_id);
      return shortId(r.grn_id, g?.grn_number);
    }
    if (r.qc_type === 'OUTBOUND' || r.production_id || r.work_order_id) {
      const prod = r.production_id ? productions.find((p) => p.production_id === r.production_id) : null;
      const woId = r.work_order_id || prod?.work_order_id;
      const wo = woId ? workOrders.find((w) => w.work_order_id === woId) : null;
      if (wo?.sales_order_id) {
        const so = salesOrders.find((s) => s.sales_order_id === wo.sales_order_id);
        return shortId(wo.sales_order_id, so?.order_number);
      }
      if (wo?.work_order_number) return wo.work_order_number;
      if (r.production_id) return shortId(r.production_id);
    }
    return '—';
  };

  const columns = [
    { key: 'qc_id', label: 'Code', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.qc_id}>{shortId(r.qc_id)}</span> },
    tab === 'rejected'
      ? {
          key: 'rejection_stage',
          label: 'Rejected Stage',
          render: (r) => {
            const stage = r.rejection_stage || (r.qc_type === 'INBOUND' ? 'INBOUND QC' : r.qc_type === 'OUTBOUND' ? 'OUTBOUND QC' : 'PRODUCTION');
            const cls =
              stage === 'INBOUND QC'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : stage === 'OUTBOUND QC'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200';
            return (
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${cls}`}>
                {stage}
              </span>
            );
          },
        }
      : { key: 'qc_type', label: 'Type' },
    { key: 'ref', label: 'Reference', render: (r) => <span className="font-mono text-[12.5px] text-slate-700" title={r.grn_id || r.production_id || ''}>{qcRefLabel(r)}</span> },
    { key: 'inspected_qty', label: tab === 'rejected' ? 'Total Qty' : 'Inspected' },
    ...(tab === 'rejected'
      ? [{ key: 'remarks', label: 'Reason / Remarks', render: (r) => <span className="text-[12.5px] text-slate-600 max-w-[180px] truncate block">{r.remarks || '—'}</span> }]
      : [{ key: 'passed_qty', label: 'Passed' }]),
    { key: 'rejected_qty', label: 'Rejected', render: (r) => <span className="font-bold text-red-600 tabular-nums">{r.rejected_qty}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewQc(r)}
            className="inline-flex items-center gap-1 px-2.5 py-1 h-[28px] text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
          </button>
          {r.status === 'PENDING' && can('qc:approve') && (
            <button
              type="button"
              onClick={() => openApproveQc(r)}
              className="inline-flex items-center justify-center px-2.5 py-1 h-[28px] text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
            >
              Approve
            </button>
          )}
        </div>
      ),
    },
  ];

  const getGrnMeta = (grnId) => {
    const grn = grns.find((g) => g.grn_id === grnId);
    if (!grn) return { totalQty: 0, unit: '' };
    const items = grn.received_items_embedded || [];
    const totalQty = items.reduce((s, i) => s + Number(i.received_qty || 0), 0);
    const units = Array.from(new Set(items.map((i) => String(i.unit || '').trim().toUpperCase()).filter(Boolean)));
    return { totalQty: Number(totalQty.toFixed(3)), unit: units.length === 1 ? units[0] : (units[0] || '') };
  };

  const getProdMeta = (prodId) => {
    const prod = productions.find((p) => p.production_id === prodId);
    if (!prod) return { totalQty: 0, unit: 'PCS' };
    const totalQty = Number(prod.sent_to_qc_qty ?? prod.produced_qty ?? 0);
    return { totalQty: Number(totalQty.toFixed(3)), unit: String(prod.unit || 'PCS').toUpperCase() };
  };

  const openNewInspection = () => {
    const nextType = tab === 'outbound' ? 'OUTBOUND' : 'INBOUND';
    const firstGrn = grns[0];
    const firstProd = productions[0];
    const meta = nextType === 'INBOUND'
      ? (firstGrn ? getGrnMeta(firstGrn.grn_id) : { totalQty: 0, unit: '' })
      : (firstProd ? getProdMeta(firstProd.production_id) : { totalQty: 0, unit: 'PCS' });
    const qtyStr = meta.totalQty > 0 ? String(meta.totalQty) : '';
    setForm({
      qc_type: nextType,
      grn_id: firstGrn?.grn_id || '',
      production_id: firstProd?.production_id || '',
      unit: meta.unit || (nextType === 'INBOUND' ? 'KG' : 'PCS'),
      inspected_qty: qtyStr,
      passed_qty: qtyStr,
      rejected_qty: 0,
      remarks: '',
    });
    setCreateOpen(true);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Quality Control (QC)"
        subtitle="Inbound GRN inspections, outbound production inspections, passed and rejected stock."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {can('qc:inspect') && (
              <Button variant="primary" size="sm" onClick={openNewInspection}><Plus className="w-3.5 h-3.5" /> New Inspection</Button>
            )}
          </div>
        }
      />
      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'inbound', label: 'Inbound QC' }, { id: 'outbound', label: 'Outbound QC' }, { id: 'passed', label: 'Passed Stock' }, { id: 'rejected', label: 'Rejected Stock' }]} />
      <LiveTable columns={columns} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={Boolean(viewQc)} onClose={() => setViewQc(null)} title={`QC Inspection — ${viewQc ? shortId(viewQc.qc_id) : ''}`} width="max-w-xl">
        {viewQc && (
          <div className="space-y-4">
            <TransactionContextPanel entityType="qc-inspection" entityId={viewQc.qc_id} currentKey="QC" />
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Type</p><p className="font-bold text-[#0F1E36] mt-0.5">{viewQc.qc_type}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewQc.status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Reference</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{qcRefLabel(viewQc)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Inspected Qty</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{viewQc.inspected_qty}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Passed Qty</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{viewQc.passed_qty}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Rejected Qty</p><p className="font-bold text-red-600 mt-0.5 tabular-nums">{viewQc.rejected_qty}</p></div>
              {viewQc.remarks && (
                <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Remarks</p><p className="text-slate-700 mt-0.5">{viewQc.remarks}</p></div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              {viewQc.status === 'PENDING' && can('qc:approve') && (
                <Button size="sm" variant="primary" onClick={() => { const row = viewQc; setViewQc(null); openApproveQc(row); }}>Approve &amp; Post</Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setViewQc(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Record QC Inspection">
        <form onSubmit={handleCreate} className="space-y-3">
          <Field label="QC Type" required>
            <select
              className={selectClass}
              value={form.qc_type}
              onChange={(e) => {
                const nextType = e.target.value;
                const meta = nextType === 'INBOUND'
                  ? getGrnMeta(form.grn_id)
                  : getProdMeta(form.production_id);
                const qtyStr = meta.totalQty > 0 ? String(meta.totalQty) : '';
                setForm({
                  ...form,
                  qc_type: nextType,
                  unit: meta.unit || (nextType === 'INBOUND' ? 'KG' : 'PCS'),
                  inspected_qty: qtyStr,
                  passed_qty: qtyStr,
                  rejected_qty: 0,
                });
              }}
            >
              <option value="INBOUND">INBOUND (GRN)</option>
              <option value="OUTBOUND">OUTBOUND (Production)</option>
            </select>
          </Field>
          {form.qc_type === 'INBOUND' ? (
            <Field label="GRN" required>
              <select
                className={selectClass}
                required
                value={form.grn_id}
                onChange={(e) => {
                  const id = e.target.value;
                  const meta = getGrnMeta(id);
                  const qtyStr = meta.totalQty > 0 ? String(meta.totalQty) : '';
                  setForm({
                    ...form,
                    grn_id: id,
                    unit: meta.unit || form.unit || 'KG',
                    inspected_qty: qtyStr,
                    passed_qty: qtyStr,
                    rejected_qty: 0,
                  });
                }}
              >
                <option value="">Select GRN</option>
                {grns.map((g) => {
                  const gm = getGrnMeta(g.grn_id);
                  return (
                    <option key={g.grn_id} value={g.grn_id}>
                      {g.grn_number}{gm.totalQty > 0 ? ` — ${gm.totalQty}${gm.unit ? ` ${gm.unit}` : ''}` : ''} ({g.status})
                    </option>
                  );
                })}
              </select>
            </Field>
          ) : (
            <Field label="Production Entry" required>
              <select
                className={selectClass}
                required
                value={form.production_id}
                onChange={(e) => {
                  const id = e.target.value;
                  const meta = getProdMeta(id);
                  const qtyStr = meta.totalQty > 0 ? String(meta.totalQty) : '';
                  setForm({
                    ...form,
                    production_id: id,
                    unit: meta.unit || form.unit || 'PCS',
                    inspected_qty: qtyStr,
                    passed_qty: qtyStr,
                    rejected_qty: 0,
                  });
                }}
              >
                <option value="">Select Production</option>
                {productions.map((p) => (
                  <option key={p.production_id} value={p.production_id}>
                    {p.production_id} (qty: {p.produced_qty} {p.unit || 'PCS'})
                  </option>
                ))}
              </select>
            </Field>
          )}
          {(() => {
            const meta = form.qc_type === 'INBOUND' ? getGrnMeta(form.grn_id) : getProdMeta(form.production_id);
            const activeUnit = form.unit || meta.unit || '';
            const maxSource = meta.totalQty > 0 ? meta.totalQty : null;
            const unitSuffix = activeUnit ? ` (${activeUnit})` : '';
            const unitSpace = activeUnit ? ` ${activeUnit}` : '';
            const inspectedNum = Number(form.inspected_qty || 0);
            const passedNum = Number(form.passed_qty || 0);
            const rejectedNum = Number(form.rejected_qty || 0);
            const maxRej = Math.max(0, Number((inspectedNum - passedNum).toFixed(3)));
            const inspExceeds = maxSource !== null && inspectedNum > maxSource + 0.001;
            const splitInvalid = inspectedNum > 0 && Math.abs(passedNum + rejectedNum - inspectedNum) > 0.001;
            const passedExceeds = inspectedNum > 0 && passedNum > inspectedNum + 0.001;
            const rejectedExceeds = inspectedNum > 0 && rejectedNum > maxRej + 0.001;
            return (
              <>
                <div className="grid grid-cols-[1fr_130px] gap-3">
                  <Field
                    label={`Inspected Qty${unitSuffix}`}
                    required
                    error={inspExceeds ? `Cannot exceed max available (${maxSource}${unitSpace}).` : undefined}
                    hint={!inspExceeds && maxSource !== null ? `Max available: ${maxSource}${unitSpace}` : undefined}
                  >
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      max={maxSource !== null ? maxSource : undefined}
                      required
                      className={`${inputClass} ${inspExceeds ? 'border-red-500 focus:border-red-500 focus:ring-red-200' : ''}`}
                      value={form.inspected_qty}
                      onChange={(e) => {
                        const val = e.target.value;
                        const insp = Number(val || 0);
                        const rej = Number(form.rejected_qty || 0);
                        setForm({
                          ...form,
                          inspected_qty: val,
                          passed_qty: val === '' ? '' : String(Math.max(0, Number((insp - rej).toFixed(3)))),
                        });
                      }}
                    />
                  </Field>
                  <Field label="Unit" required>
                    <select
                      className={selectClass}
                      value={activeUnit || 'KG'}
                      onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    >
                      <option value="KG">KG</option>
                      <option value="GRAM">GRAM</option>
                      <option value="PACK">PACK</option>
                      <option value="BOX">BOX</option>
                      <option value="PCS">PCS</option>
                      <option value="ROLL">ROLL</option>
                      <option value="CARTON">CARTON</option>
                      <option value="DOZEN">DOZEN</option>
                      <option value="SET">SET</option>
                      <option value="BUNDLE">BUNDLE</option>
                      <option value="UNIT">UNIT</option>
                    </select>
                  </Field>
                </div>
                <Field
                  label={`Passed Qty${unitSuffix}`}
                  required
                  error={passedExceeds ? `Cannot exceed inspected qty (${inspectedNum}${unitSpace}).` : undefined}
                  hint={!passedExceeds && inspectedNum > 0 ? `Max: ${inspectedNum}${unitSpace}` : undefined}
                >
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max={inspectedNum > 0 ? inspectedNum : undefined}
                    required
                    className={`${inputClass} ${passedExceeds ? 'border-red-500 focus:border-red-500 focus:ring-red-200' : ''}`}
                    value={form.passed_qty}
                    onChange={(e) => {
                      const val = e.target.value;
                      const p = Number(val || 0);
                      setForm({
                        ...form,
                        passed_qty: val,
                        rejected_qty: val === '' ? '0' : String(Math.max(0, Number((inspectedNum - p).toFixed(3)))),
                      });
                    }}
                  />
                </Field>
                <Field
                  label={`Rejected Qty${unitSuffix}`}
                  required
                  error={rejectedExceeds || splitInvalid ? `Passed + Rejected must equal Inspected qty (${inspectedNum}${unitSpace}).` : undefined}
                  hint={!rejectedExceeds && !splitInvalid && inspectedNum > 0 ? `Max remaining: ${maxRej}${unitSpace}` : undefined}
                >
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    max={inspectedNum > 0 ? maxRej : undefined}
                    required
                    className={`${inputClass} ${rejectedExceeds || splitInvalid ? 'border-red-500 focus:border-red-500 focus:ring-red-200' : ''}`}
                    value={form.rejected_qty}
                    onChange={(e) => setForm({ ...form, rejected_qty: e.target.value })}
                  />
                </Field>
              </>
            );
          })()}
          <Field label="Remarks"><input className={inputClass} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></Field>
          {(() => {
            const meta = form.qc_type === 'INBOUND' ? getGrnMeta(form.grn_id) : getProdMeta(form.production_id);
            const maxSource = meta.totalQty > 0 ? meta.totalQty : null;
            const insp = Number(form.inspected_qty || 0);
            const pass = Number(form.passed_qty || 0);
            const rej = Number(form.rejected_qty || 0);
            const hasQtyError =
              insp <= 0 ||
              (maxSource !== null && insp > maxSource + 0.001) ||
              pass < 0 ||
              rej < 0 ||
              Math.abs(pass + rej - insp) > 0.001;
            return (
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Cancel</Button>
                <Button variant="primary" type="submit" disabled={hasQtyError}>Save Inspection</Button>
              </div>
            );
          })()}
        </form>
      </Modal>
      <Modal
        open={Boolean(approveItem)}
        onClose={() => !approveSaving && setApproveItem(null)}
        title={`Approve QC Inspection — ${approveItem ? shortId(approveItem.qc_id) : ''}`}
        subtitle="Verify inspected, passed, and rejected quantities before finalizing"
        width="max-w-lg"
      >
        {approveItem && (
          <form onSubmit={submitApproveQc} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <Field label="Inspected Qty" required hint={`Max: ${approveItem.inspected_qty}`}>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max={Number(approveItem.inspected_qty || 0)}
                  required
                  className={`${inputClass} font-bold text-[#0F1E36]`}
                  value={approveForm.inspected_qty}
                  onChange={(e) => {
                    const val = e.target.value;
                    const insp = Number(val || 0);
                    const rej = Number(approveForm.rejected_qty || 0);
                    setApproveForm((prev) => ({
                      ...prev,
                      inspected_qty: val,
                      passed_qty: String(Math.max(0, Number((insp - rej).toFixed(3)))),
                    }));
                  }}
                />
              </Field>
              <Field label="Passed Qty" required hint={`Max: ${approveForm.inspected_qty || 0}`}>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  max={Number(approveForm.inspected_qty || 0)}
                  required
                  className={`${inputClass} font-bold text-[#17523F]`}
                  value={approveForm.passed_qty}
                  onChange={(e) => {
                    const val = e.target.value;
                    const insp = Number(approveForm.inspected_qty || 0);
                    const p = Number(val || 0);
                    setApproveForm((prev) => ({
                      ...prev,
                      passed_qty: val,
                      rejected_qty: String(Math.max(0, Number((insp - p).toFixed(3)))),
                    }));
                  }}
                />
              </Field>
              <Field label="Rejected Qty" required hint={`Max: ${approveForm.inspected_qty || 0}`}>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  max={Number(approveForm.inspected_qty || 0)}
                  required
                  className={`${inputClass} font-bold text-red-600`}
                  value={approveForm.rejected_qty}
                  onChange={(e) => {
                    const val = e.target.value;
                    const insp = Number(approveForm.inspected_qty || 0);
                    const r = Number(val || 0);
                    setApproveForm((prev) => ({
                      ...prev,
                      rejected_qty: val,
                      passed_qty: String(Math.max(0, Number((insp - r).toFixed(3)))),
                    }));
                  }}
                />
              </Field>
            </div>
            <Field label="Remarks">
              <textarea
                rows={2}
                className={inputClass}
                placeholder="QC inspection findings or rejection reason..."
                value={approveForm.remarks}
                onChange={(e) => setApproveForm({ ...approveForm, remarks: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E6ECE9]">
              <Button variant="secondary" type="button" disabled={approveSaving} onClick={() => setApproveItem(null)}>Cancel</Button>
              <Button variant="accent" type="submit" disabled={approveSaving}>
                {approveSaving ? 'Approving...' : 'Approve QC'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
