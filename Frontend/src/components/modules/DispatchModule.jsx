/**
 * @file Module 8: Delivery & Dispatch — Create vehicle dispatches, delivery records, and status updates.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, sanitizePhone, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function DispatchModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('dispatches');
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [dspOpen, setDspOpen] = useState(false);
  const [dspForm, setDspForm] = useState({ customer_id: '', vehicle_number: '', driver_name: '', driver_phone: '', invoice_id: '' });

  const [delOpen, setDelOpen] = useState(false);
  const [delForm, setDelForm] = useState({ dispatch_id: '', delivery_address: '', receiver_name: '', receiver_phone: '', delivery_status: 'PENDING' });

  const [viewDsp, setViewDsp] = useState(null);
  const [viewDel, setViewDel] = useState(null);
  const [editDel, setEditDel] = useState(null);
  const [editDelStatus, setEditDelStatus] = useState('PENDING');

  const loadRefs = useCallback(async () => {
    try {
      const [cRes, iRes, dRes] = await Promise.all([
        api.get('/customers', { params: { limit: 100 } }),
        api.get('/sales-invoices', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/dispatches', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
      ]);
      setCustomers(extractItems(cRes));
      setInvoices(extractItems(iRes));
      setDispatches(extractItems(dRes));
    } catch {
      // handled per tab
    }
  }, [activeBranchId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'dispatches') setRows(extractItems(await api.get('/dispatches', { params })));
      else setRows(extractItems(await api.get('/deliveries', { params })));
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

  const createDispatch = async (e) => {
    e.preventDefault();
    try {
      await api.post('/dispatches', {
        branch_id: activeBranchId,
        customer_id: dspForm.customer_id,
        vehicle_number: dspForm.vehicle_number,
        driver_name: dspForm.driver_name,
        driver_phone: dspForm.driver_phone,
        invoice_references_embedded: dspForm.invoice_id ? [{ invoice_id: dspForm.invoice_id }] : [],
      });
      toast('Vehicle dispatch created.');
      setDspOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const createDelivery = async (e) => {
    e.preventDefault();
    try {
      await api.post('/deliveries', { branch_id: activeBranchId, ...delForm });
      toast('Delivery record created.');
      setDelOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const markDelivered = async (deliveryId) => {
    try {
      await api.patch(`/deliveries/${deliveryId}/status`, { delivery_status: 'DELIVERED' });
      toast('Marked as delivered.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const updateDeliveryStatus = async (e) => {
    e.preventDefault();
    if (!editDel) return;
    try {
      await api.patch(`/deliveries/${editDel.delivery_id}/status`, { delivery_status: editDelStatus });
      toast('Delivery status updated.');
      setEditDel(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const dispatchLabel = (id) => {
    const d = dispatches.find((x) => x.dispatch_id === id);
    return shortId(id, d?.dispatch_number);
  };

  const columnsMap = {
    dispatches: [
      { key: 'dispatch_number', label: 'Dispatch #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.dispatch_id}>{shortId(r.dispatch_id, r.dispatch_number)}</span> },
      { key: 'dispatch_date', label: 'Date', render: (r) => formatDate(r.dispatch_date) },
      { key: 'vehicle_number', label: 'Vehicle' },
      { key: 'driver_name', label: 'Driver' },
      { key: 'driver_phone', label: 'Phone' },
      { key: 'invoices', label: 'Invoices', render: (r) => (r.invoice_references_embedded || []).length },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => (
            <button
              type="button"
              onClick={() => setViewDsp(r)}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
            </button>
        ),
      },
    ],
    deliveries: [
      { key: 'delivery_number', label: 'Delivery #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.delivery_id}>{shortId(r.delivery_id, r.delivery_number)}</span> },
      { key: 'delivery_date', label: 'Date', render: (r) => formatDate(r.delivery_date) },
      { key: 'dispatch_id', label: 'Dispatch #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.dispatch_id}>{dispatchLabel(r.dispatch_id)}</span> },
      { key: 'receiver_name', label: 'Receiver' },
      { key: 'delivery_address', label: 'Address' },
      { key: 'delivery_status', label: 'Status', render: (r) => <StatusText status={r.delivery_status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setViewDel(r)}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
            </button>
            {can('delivery:update') && (
              <button
                type="button"
                onClick={() => { setEditDel(r); setEditDelStatus(r.delivery_status || 'PENDING'); }}
                className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3 h-3 text-[#2F6F5E]" /> Status
              </button>
            )}
            {r.delivery_status !== 'DELIVERED' && can('delivery:update') && (
              <button
                type="button"
                onClick={() => markDelivered(r.delivery_id)}
                className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
              >
                Delivered
              </button>
            )}
          </div>
        ),
      },
    ],
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Delivery & Dispatch"
        subtitle="Vehicle dispatches and delivery tracking register."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => { load(); loadRefs(); }}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {tab === 'dispatches' && can('dispatch:create') && <Button variant="primary" size="sm" onClick={() => { setDspForm({ customer_id: customers[0]?.customer_id || '', vehicle_number: '', driver_name: '', driver_phone: '', invoice_id: '' }); setDspOpen(true); }}><Plus className="w-3.5 h-3.5" /> New Dispatch</Button>}
            {tab === 'deliveries' && can('delivery:create') && <Button variant="primary" size="sm" onClick={() => { setDelForm({ dispatch_id: dispatches[0]?.dispatch_id || '', delivery_address: '', receiver_name: '', receiver_phone: '', delivery_status: 'PENDING' }); setDelOpen(true); }}><Plus className="w-3.5 h-3.5" /> New Delivery</Button>}
          </div>
        }
      />
      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'dispatches', label: 'Vehicle Dispatches' }, { id: 'deliveries', label: 'Delivery Register' }]} />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={dspOpen} onClose={() => setDspOpen(false)} title="Create Vehicle Dispatch">
        <form onSubmit={createDispatch} className="space-y-3">
          <Field label="Customer" required><select className={selectClass} required value={dspForm.customer_id} onChange={(e) => setDspForm({ ...dspForm, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
          <Field label="Vehicle Number" required><input className={inputClass} required value={dspForm.vehicle_number} onChange={(e) => setDspForm({ ...dspForm, vehicle_number: e.target.value })} /></Field>
          <Field label="Driver Name" required><input className={inputClass} required value={dspForm.driver_name} onChange={(e) => setDspForm({ ...dspForm, driver_name: e.target.value })} /></Field>
          <Field label="Driver Phone" required hint="10 digits only"><input type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="Enter a valid 10-digit phone number" placeholder="9876543210" className={inputClass} required value={dspForm.driver_phone} onChange={(e) => setDspForm({ ...dspForm, driver_phone: sanitizePhone(e.target.value) })} /></Field>
          <Field label="Invoice (optional)"><select className={selectClass} value={dspForm.invoice_id} onChange={(e) => setDspForm({ ...dspForm, invoice_id: e.target.value })}><option value="">None</option>{invoices.map((i) => <option key={i.invoice_id} value={i.invoice_id}>{i.invoice_number}</option>)}</select></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setDspOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create Dispatch</Button></div>
        </form>
      </Modal>

      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Create Delivery Record">
        <form onSubmit={createDelivery} className="space-y-3">
          <Field label="Dispatch" required><select className={selectClass} required value={delForm.dispatch_id} onChange={(e) => setDelForm({ ...delForm, dispatch_id: e.target.value })}>{dispatches.map((d) => <option key={d.dispatch_id} value={d.dispatch_id}>{d.dispatch_number} ({d.vehicle_number})</option>)}</select></Field>
          <Field label="Receiver Name" required><input className={inputClass} required value={delForm.receiver_name} onChange={(e) => setDelForm({ ...delForm, receiver_name: e.target.value })} /></Field>
          <Field label="Receiver Phone" required hint="10 digits only"><input type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="Enter a valid 10-digit phone number" placeholder="9876543210" className={inputClass} required value={delForm.receiver_phone} onChange={(e) => setDelForm({ ...delForm, receiver_phone: sanitizePhone(e.target.value) })} /></Field>
          <Field label="Delivery Address" required><input className={inputClass} required value={delForm.delivery_address} onChange={(e) => setDelForm({ ...delForm, delivery_address: e.target.value })} /></Field>
          <Field label="Status"><select className={selectClass} value={delForm.delivery_status} onChange={(e) => setDelForm({ ...delForm, delivery_status: e.target.value })}><option>PENDING</option><option>IN_TRANSIT</option><option>PARTIALLY_DELIVERED</option><option>DELIVERED</option><option>FAILED</option></select></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setDelOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Save Delivery</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(viewDsp)} onClose={() => setViewDsp(null)} title={`Dispatch — ${viewDsp ? shortId(viewDsp.dispatch_id, viewDsp.dispatch_number) : ''}`} width="max-w-lg">
        {viewDsp && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Date</p><p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewDsp.dispatch_date)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewDsp.status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Vehicle</p><p className="font-bold text-[#0F1E36] mt-0.5">{viewDsp.vehicle_number}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Driver</p><p className="font-semibold text-slate-700 mt-0.5">{viewDsp.driver_name} ({viewDsp.driver_phone})</p></div>
              <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Linked Invoices</p><p className="font-semibold text-[#174236] mt-0.5">{(viewDsp.invoice_references_embedded || []).map((i) => shortId(i.invoice_id, i.invoice_number)).join(', ') || 'None'}</p></div>
            </div>
            <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setViewDsp(null)}>Close</Button></div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(viewDel)} onClose={() => setViewDel(null)} title={`Delivery — ${viewDel ? shortId(viewDel.delivery_id, viewDel.delivery_number) : ''}`} width="max-w-lg">
        {viewDel && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Dispatch #</p><p className="font-mono font-bold text-[#174236] mt-0.5">{dispatchLabel(viewDel.dispatch_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewDel.delivery_status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Receiver</p><p className="font-semibold text-slate-700 mt-0.5">{viewDel.receiver_name}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Phone</p><p className="font-semibold text-slate-700 mt-0.5">{viewDel.receiver_phone || '—'}</p></div>
              <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Address</p><p className="text-slate-700 mt-0.5">{viewDel.delivery_address}</p></div>
            </div>
            <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setViewDel(null)}>Close</Button></div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editDel)} onClose={() => setEditDel(null)} title="Update Delivery Status" width="max-w-sm">
        <form onSubmit={updateDeliveryStatus} className="space-y-3">
          <Field label="Delivery Status" required>
            <select className={selectClass} value={editDelStatus} onChange={(e) => setEditDelStatus(e.target.value)}>
              <option>PENDING</option>
              <option>IN_TRANSIT</option>
              <option>PARTIALLY_DELIVERED</option>
              <option>DELIVERED</option>
              <option>FAILED</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setEditDel(null)}>Cancel</Button><Button variant="primary" type="submit">Update</Button></div>
        </form>
      </Modal>
    </div>
  );
}
