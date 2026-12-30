/**
 * @file Module 7: Production — Work Orders, Material Issue, Production Entry & Packaging.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function ProductionModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('pending');
  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [locations, setLocations] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [salesOrders, setSalesOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [productions, setProductions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [woOpen, setWoOpen] = useState(false);
  const [woForm, setWoForm] = useState({ product_id: '', planned_qty: '', sales_order_id: '' });

  const [issueOpen, setIssueOpen] = useState(false);
  const [issueForm, setIssueForm] = useState({ work_order_id: '', material_id: '', location_id: '', issued_qty: '', roll_id: '' });

  const [peOpen, setPeOpen] = useState(false);
  const [peForm, setPeForm] = useState({ work_order_id: '', produced_qty: '' });

  const [pkgOpen, setPkgOpen] = useState(false);
  const [pkgForm, setPkgForm] = useState({ production_id: '', location_id: '', packed_qty: '', packaging_type: 'CARTON' });

  const [viewWo, setViewWo] = useState(null);
  const [viewPkg, setViewPkg] = useState(null);

  const loadRefs = useCallback(async () => {
    try {
      const [fgRes, rmRes, lRes, woRes, peRes, soRes, cRes] = await Promise.all([
        api.get('/finished-goods', { params: { limit: 100 } }),
        api.get('/raw-materials', { params: { limit: 100 } }),
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }),
        api.get('/work-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/production-entries', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/sales-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }).catch(() => null),
        api.get('/customers', { params: { limit: 100 } }).catch(() => null),
      ]);
      setProducts(extractItems(fgRes));
      setMaterials(extractItems(rmRes));
      setLocations(extractItems(lRes));
      setWorkOrders(extractItems(woRes));
      setProductions(extractItems(peRes));
      setSalesOrders(soRes ? extractItems(soRes) : []);
      setCustomers(cRes ? extractItems(cRes) : []);
    } catch {
      // handled per tab
    }
  }, [activeBranchId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'pending') {
        const [woPendingRes, soConfRes] = await Promise.all([
          api.get('/work-orders', { params: { ...params, status: 'PENDING' } }),
          api.get('/sales-orders', { params: { ...params, status: 'CONFIRMED' } }).catch(() => null),
        ]);
        const pendingWos = extractItems(woPendingRes);
        const linkedSoIds = new Set(pendingWos.map((w) => w.sales_order_id).filter(Boolean));
        const confirmedSos = soConfRes ? extractItems(soConfRes) : [];
        const orphanSoRows = confirmedSos
          .filter((so) => !linkedSoIds.has(so.sales_order_id))
          .map((so) => {
            const totalQty = (so.items_embedded || []).reduce((s, i) => s + Number(i.ordered_qty || 0), 0);
            return {
              work_order_id: `PENDING_SO_${so.sales_order_id}`,
              work_order_number: 'Awaiting WO',
              sales_order_id: so.sales_order_id,
              planned_qty: totalQty,
              BOM_snapshot_embedded: [],
              status: 'CONFIRMED',
              _isSalesOrder: true,
              _salesOrder: so,
            };
          });
        setRows([...pendingWos, ...orphanSoRows]);
      }
      if (tab === 'wip') setRows(extractItems(await api.get('/work-orders', { params: { ...params, status: 'WORK_IN_PROCESS' } })));
      if (tab === 'packaging') setRows(extractItems(await api.get('/packaging', { params })));
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, activeBranchId]);

  useEffect(() => {
    load();
    loadRefs();
  }, [load, loadRefs]);

  const submitWo = async (e) => {
    e.preventDefault();
    try {
      await api.post('/work-orders', {
        branch_id: activeBranchId,
        sales_order_id: woForm.sales_order_id || null,
        production_items_embedded: [{ product_id: woForm.product_id, planned_qty: Number(woForm.planned_qty) }],
      });
      toast('Work order created.');
      setWoOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const submitIssue = async (e) => {
    e.preventDefault();
    try {
      await api.post('/material-issues', {
        branch_id: activeBranchId,
        work_order_id: issueForm.work_order_id,
        materials_embedded: [{ material_id: issueForm.material_id, location_id: issueForm.location_id, issued_qty: Number(issueForm.issued_qty), roll_id: issueForm.roll_id || null }],
      });
      toast('Materials issued to work order.');
      setIssueOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const submitPe = async (e) => {
    e.preventDefault();
    try {
      await api.post('/production-entries', { branch_id: activeBranchId, work_order_id: peForm.work_order_id, produced_qty: Number(peForm.produced_qty) });
      toast('Production entry recorded (pending outbound QC).');
      setPeOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const submitPkg = async (e) => {
    e.preventDefault();
    try {
      await api.post('/packaging', { branch_id: activeBranchId, ...pkgForm, packed_qty: Number(pkgForm.packed_qty) });
      toast('Packaging completed and FG stock posted.');
      setPkgOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const locLabel = (id) => {
    const l = locations.find((x) => x.location_id === id);
    return l ? (l.location_code || l.location_name) : shortId(id);
  };

  const soLabel = (id) => {
    if (!id) return 'Internal';
    const so = salesOrders.find((x) => x.sales_order_id === id);
    return so ? so.order_number : shortId(id);
  };

  const createWoFromConfirmedSo = async (so) => {
    try {
      const items = (so.items_embedded || []).map((i) => ({
        product_id: i.product_id,
        planned_qty: Number(i.ordered_qty),
      }));
      if (items.length === 0) {
        toast('Sales order has no items.', 'error');
        return;
      }
      await api.post('/work-orders', {
        branch_id: so.branch_id || activeBranchId,
        sales_order_id: so.sales_order_id,
        production_items_embedded: items,
      });
      toast(`Work order created for ${so.order_number}.`);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const soById = (id) => salesOrders.find((x) => x.sales_order_id === id) || null;
  const customerName = (id) => {
    const c = customers.find((x) => x.customer_id === id);
    return c ? c.customer_name : '—';
  };
  const productSummary = (r) => {
    const items = r._isSalesOrder ? (r._salesOrder?.items_embedded || []) : (r.production_items_embedded || []);
    if (items.length === 0) return '—';
    return items
      .map((i) => {
        const fg = products.find((p) => p.product_id === i.product_id);
        const name = i.product_name || fg?.product_name || shortId(i.product_id);
        const qty = i.ordered_qty ?? i.planned_qty ?? '';
        const unit = i.unit || fg?.unit || '';
        return `${name} (${qty}${unit ? ` ${unit}` : ''})`;
      })
      .join(', ');
  };

  const woColumns = [
    { key: 'work_order_number', label: 'WO #', render: (r) => r._isSalesOrder ? <span className="text-[12px] font-semibold text-amber-700 whitespace-nowrap">Awaiting WO</span> : <span className="font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap" title={r.work_order_id}>{shortId(r.work_order_id, r.work_order_number)}</span> },
    { key: 'sales_order_id', label: 'Sales Order', render: (r) => r.sales_order_id ? <span className="font-mono text-[12.5px] font-semibold text-slate-700 whitespace-nowrap" title={r.sales_order_id}>{soLabel(r.sales_order_id)}</span> : 'Internal' },
    {
      key: 'customer',
      label: 'Customer',
      render: (r) => {
        const so = r._salesOrder || soById(r.sales_order_id);
        return so ? <span className="font-semibold text-[#0F1E36] whitespace-nowrap">{customerName(so.customer_id)}</span> : '—';
      },
    },
    {
      key: 'products',
      label: 'Product(s)',
      render: (r) => <span className="text-[12.5px] text-slate-700">{productSummary(r)}</span>,
    },
    {
      key: 'delivery_date',
      label: 'Delivery Date',
      render: (r) => {
        const so = r._salesOrder || soById(r.sales_order_id);
        return so?.expected_delivery_date ? formatDate(so.expected_delivery_date) : '—';
      },
    },
    { key: 'planned_qty', label: 'Qty', render: (r) => <span className="font-bold tabular-nums">{r.planned_qty}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewWo(r)}
            className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
          </button>
          {r._isSalesOrder && can('work_orders:create') && (
            <button
              type="button"
              onClick={() => createWoFromConfirmedSo(r._salesOrder)}
              className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
            >
              Start WO
            </button>
          )}
        </div>
      ),
    },
  ];

  const pkgColumns = [
    { key: 'packaging_id', label: 'Packaging Code', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.packaging_id}>{shortId(r.packaging_id)}</span> },
    { key: 'packaging_date', label: 'Date', render: (r) => formatDate(r.packaging_date) },
    { key: 'production_id', label: 'Production Code', render: (r) => <span className="font-mono text-[12.5px] text-slate-700" title={r.production_id}>{shortId(r.production_id)}</span> },
    { key: 'location_id', label: 'FG Location', render: (r) => locLabel(r.location_id) },
    { key: 'packed_qty', label: 'Packed Qty' },
    { key: 'packaging_type', label: 'Type' },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <button
          type="button"
          onClick={() => setViewPkg(r)}
          className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
        >
          <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Production"
        subtitle="Work orders, material issue, production entries, and packaging into FG inventory."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => { load(); loadRefs(); }}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {can('work_orders:create') && <Button variant="primary" size="sm" onClick={() => { setWoForm({ product_id: products[0]?.product_id || '', planned_qty: '', sales_order_id: '' }); setWoOpen(true); }}><Plus className="w-3.5 h-3.5" /> Work Order</Button>}
            {can('material_issues:create') && <Button variant="secondary" size="sm" onClick={() => { setIssueForm({ work_order_id: workOrders[0]?.work_order_id || '', material_id: materials[0]?.material_id || '', location_id: locations[0]?.location_id || '', issued_qty: '', roll_id: '' }); setIssueOpen(true); }}>Issue Material</Button>}
            {can('production:create') && <Button variant="secondary" size="sm" onClick={() => { setPeForm({ work_order_id: workOrders[0]?.work_order_id || '', produced_qty: '' }); setPeOpen(true); }}>Production Entry</Button>}
            {can('packaging:create') && <Button variant="secondary" size="sm" onClick={() => { setPkgForm({ production_id: productions[0]?.production_id || '', location_id: locations[0]?.location_id || '', packed_qty: '', packaging_type: 'CARTON' }); setPkgOpen(true); }}>Pack Goods</Button>}
          </div>
        }
      />

      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'pending', label: 'Pending for Production' }, { id: 'wip', label: 'Work in Process' }, { id: 'packaging', label: 'Packaging' }]} />
      <LiveTable columns={tab === 'packaging' ? pkgColumns : woColumns} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={woOpen} onClose={() => setWoOpen(false)} title="Create Work Order">
        <form onSubmit={submitWo} className="space-y-3">
          <Field label="Finished Good" required><select className={selectClass} required value={woForm.product_id} onChange={(e) => setWoForm({ ...woForm, product_id: e.target.value })}>{products.map((p) => <option key={p.product_id} value={p.product_id}>{p.product_name}</option>)}</select></Field>
          <Field label="Planned Qty" required><input type="number" step="0.001" required className={inputClass} value={woForm.planned_qty} onChange={(e) => setWoForm({ ...woForm, planned_qty: e.target.value })} /></Field>
          <Field label="Sales Order ID (optional)"><input className={inputClass} value={woForm.sales_order_id} onChange={(e) => setWoForm({ ...woForm, sales_order_id: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setWoOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create</Button></div>
        </form>
      </Modal>

      <Modal open={issueOpen} onClose={() => setIssueOpen(false)} title="Issue Material to Work Order">
        <form onSubmit={submitIssue} className="space-y-3">
          <Field label="Work Order" required><select className={selectClass} required value={issueForm.work_order_id} onChange={(e) => setIssueForm({ ...issueForm, work_order_id: e.target.value })}>{workOrders.map((w) => <option key={w.work_order_id} value={w.work_order_id}>{w.work_order_number} ({w.status})</option>)}</select></Field>
          <Field label="Raw Material" required><select className={selectClass} required value={issueForm.material_id} onChange={(e) => setIssueForm({ ...issueForm, material_id: e.target.value })}>{materials.map((m) => <option key={m.material_id} value={m.material_id}>{m.material_name}</option>)}</select></Field>
          <Field label="From Location" required><select className={selectClass} required value={issueForm.location_id} onChange={(e) => setIssueForm({ ...issueForm, location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="Issued Qty" required><input type="number" step="0.001" required className={inputClass} value={issueForm.issued_qty} onChange={(e) => setIssueForm({ ...issueForm, issued_qty: e.target.value })} /></Field>
          <Field label="Roll ID (optional)"><input className={inputClass} value={issueForm.roll_id} onChange={(e) => setIssueForm({ ...issueForm, roll_id: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setIssueOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Issue</Button></div>
        </form>
      </Modal>

      <Modal open={peOpen} onClose={() => setPeOpen(false)} title="Record Production Entry">
        <form onSubmit={submitPe} className="space-y-3">
          <Field label="Work Order" required><select className={selectClass} required value={peForm.work_order_id} onChange={(e) => setPeForm({ ...peForm, work_order_id: e.target.value })}>{workOrders.map((w) => <option key={w.work_order_id} value={w.work_order_id}>{w.work_order_number} (planned: {w.planned_qty})</option>)}</select></Field>
          <Field label="Produced Qty" required><input type="number" step="0.001" required className={inputClass} value={peForm.produced_qty} onChange={(e) => setPeForm({ ...peForm, produced_qty: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setPeOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Record</Button></div>
        </form>
      </Modal>

      <Modal open={pkgOpen} onClose={() => setPkgOpen(false)} title="Pack QC-Passed Finished Goods">
        <form onSubmit={submitPkg} className="space-y-3">
          <Field label="Production Entry" required><select className={selectClass} required value={pkgForm.production_id} onChange={(e) => setPkgForm({ ...pkgForm, production_id: e.target.value })}>{productions.map((p) => <option key={p.production_id} value={p.production_id}>{p.production_id} ({p.status})</option>)}</select></Field>
          <Field label="FG Store Location" required><select className={selectClass} required value={pkgForm.location_id} onChange={(e) => setPkgForm({ ...pkgForm, location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="Packed Qty" required><input type="number" step="0.001" required className={inputClass} value={pkgForm.packed_qty} onChange={(e) => setPkgForm({ ...pkgForm, packed_qty: e.target.value })} /></Field>
          <Field label="Packaging Type"><input className={inputClass} value={pkgForm.packaging_type} onChange={(e) => setPkgForm({ ...pkgForm, packaging_type: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setPkgOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Pack & Post</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(viewWo)} onClose={() => setViewWo(null)} title={viewWo?._isSalesOrder ? `Sales Order — ${soLabel(viewWo.sales_order_id)}` : `Work Order — ${viewWo ? shortId(viewWo.work_order_id, viewWo.work_order_number) : ''}`} width="max-w-xl">
        {viewWo && (() => {
          const linkedSo = viewWo._salesOrder || soById(viewWo.sales_order_id);
          const itemRows = viewWo._isSalesOrder ? (linkedSo?.items_embedded || []) : (viewWo.production_items_embedded || []);
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Sales Order</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{soLabel(viewWo.sales_order_id)}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Customer</p><p className="font-bold text-[#0F1E36] mt-0.5">{linkedSo ? customerName(linkedSo.customer_id) : '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewWo.status} /></div></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Order Date</p><p className="font-semibold text-slate-700 mt-0.5">{linkedSo?.order_date ? formatDate(linkedSo.order_date) : '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Delivery Date</p><p className="font-semibold text-slate-700 mt-0.5">{linkedSo?.expected_delivery_date ? formatDate(linkedSo.expected_delivery_date) : '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Order Total</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{linkedSo ? formatINR(linkedSo.total_amount) : '—'}</p></div>
              </div>

              {itemRows.length > 0 && (
                <div className="rounded-xl border border-[#DCE5E1] overflow-hidden">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                        <th className="px-3.5 py-2 font-bold">Product</th>
                        <th className="px-3.5 py-2 font-bold text-right">Qty</th>
                        <th className="px-3.5 py-2 font-bold text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {itemRows.map((it, idx) => {
                        const fg = products.find((p) => p.product_id === it.product_id);
                        return (
                          <tr key={idx}>
                            <td className="px-3.5 py-2 font-semibold text-[#0F1E36]">{it.product_name || fg?.product_name || shortId(it.product_id)}</td>
                            <td className="px-3.5 py-2 text-right font-bold tabular-nums">{it.ordered_qty ?? it.planned_qty} {it.unit || fg?.unit || ''}</td>
                            <td className="px-3.5 py-2 text-right tabular-nums text-slate-600">{it.unit_price !== undefined ? formatINR(it.unit_price) : '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {(viewWo.BOM_snapshot_embedded || []).length > 0 && (
                <div className="rounded-xl border border-[#DCE5E1] overflow-hidden">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                        <th className="px-3.5 py-2 font-bold">BOM Material</th>
                        <th className="px-3.5 py-2 font-bold text-right">Qty / Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {(viewWo.BOM_snapshot_embedded || []).map((b, idx) => (
                        <tr key={idx}>
                          <td className="px-3.5 py-2 font-semibold text-[#0F1E36]">{b.material_name || shortId(b.material_id)}</td>
                          <td className="px-3.5 py-2 text-right tabular-nums">{b.quantity_required ?? b.qty_per_unit ?? b.required_qty ?? '—'} {b.unit || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end gap-2">
                {viewWo._isSalesOrder && can('work_orders:create') && (
                  <Button size="sm" variant="primary" onClick={() => { const so = viewWo._salesOrder; setViewWo(null); createWoFromConfirmedSo(so); }}>
                    Start WO
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setViewWo(null)}>Close</Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal open={Boolean(viewPkg)} onClose={() => setViewPkg(null)} title={`Packaging — ${viewPkg ? shortId(viewPkg.packaging_id) : ''}`} width="max-w-lg">
        {viewPkg && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Date</p><p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewPkg.packaging_date)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewPkg.status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Production Code</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{shortId(viewPkg.production_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">FG Location</p><p className="font-semibold text-slate-700 mt-0.5">{locLabel(viewPkg.location_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Packed Qty</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{viewPkg.packed_qty}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Packaging Type</p><p className="font-semibold text-slate-700 mt-0.5">{viewPkg.packaging_type}</p></div>
            </div>
            <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setViewPkg(null)}>Close</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
