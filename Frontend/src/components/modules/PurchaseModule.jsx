/**
 * @file Module 3: Purchase — PO create/approve/cancel, GRN receipt (with rolls),
 * and Supplier Outstanding + Supplier Payments.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

export function PurchaseModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('pos');
  const [rows, setRows] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [locations, setLocations] = useState([]);
  const [approvedPos, setApprovedPos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [poOpen, setPoOpen] = useState(false);
  const [poForm, setPoForm] = useState({ supplier_id: '', material_id: '', ordered_qty: '', unit_price: '', gst_rate: 12 });

  const [grnOpen, setGrnOpen] = useState(false);
  const [grnForm, setGrnForm] = useState({ po_id: '', material_id: '', received_qty: '', supplier_bill_number: '', supplier_bill_date: new Date().toISOString().slice(0, 10), bill_amount: '', location_id: '', is_roll_based: false, roll_number: '' });

  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ supplier_id: '', amount: '', payment_mode: 'BANK_TRANSFER', grn_id: '', allocated_amount: '' });

  const loadRefs = useCallback(async () => {
    try {
      const [supRes, matRes, locRes, poRes] = await Promise.all([
        api.get('/suppliers', { params: { limit: 100 } }),
        api.get('/raw-materials', { params: { limit: 100 } }),
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }),
        api.get('/purchase-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
      ]);
      setSuppliers(extractItems(supRes));
      setMaterials(extractItems(matRes));
      setLocations(extractItems(locRes));
      setApprovedPos(extractItems(poRes).filter((p) => ['APPROVED', 'PARTIALLY_RECEIVED'].includes(p.status)));
    } catch {
      // handled per tab
    }
  }, [activeBranchId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'pos') {
        setRows(extractItems(await api.get('/purchase-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } })));
      } else if (tab === 'grns') {
        setRows(extractItems(await api.get('/grns', { params: { branch_id: activeBranchId || undefined, limit: 100 } })));
      } else {
        const list = extractItems(await api.get('/suppliers', { params: { limit: 100 } }));
        const balances = await Promise.all(
          list.map(async (s) => {
            const detail = await api.get(`/suppliers/${s.supplier_id}`);
            return { ...s, ...(detail.data?.balance || {}) };
          })
        );
        setRows(balances);
      }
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

  const handleCreatePo = async (e) => {
    e.preventDefault();
    try {
      await api.post('/purchase-orders', {
        branch_id: activeBranchId,
        supplier_id: poForm.supplier_id,
        items_embedded: [{
          material_id: poForm.material_id,
          ordered_qty: Number(poForm.ordered_qty),
          unit_price: Number(poForm.unit_price),
          gst_rate: Number(poForm.gst_rate),
        }],
      });
      toast('Purchase order created.');
      setPoOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const approvePo = async (poId) => {
    const ok = await askConfirm({ title: 'Approve Purchase Order?', message: 'Approved POs become eligible for GRN material receipt.', confirmLabel: 'Approve' });
    if (!ok) return;
    try {
      await api.post(`/purchase-orders/${poId}/approve`);
      toast('Purchase order approved.');
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const cancelPo = async (poId) => {
    const ok = await askConfirm({ title: 'Cancel Purchase Order?', message: 'This cannot be undone.', confirmLabel: 'Cancel PO', danger: true });
    if (!ok) return;
    try {
      await api.post(`/purchase-orders/${poId}/cancel`);
      toast('Purchase order cancelled.', 'info');
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleCreateGrn = async (e) => {
    e.preventDefault();
    try {
      const qty = Number(grnForm.received_qty);
      await api.post('/grns', {
        branch_id: activeBranchId,
        po_id: grnForm.po_id,
        supplier_bill_number: grnForm.supplier_bill_number,
        supplier_bill_date: grnForm.supplier_bill_date,
        bill_amount: Number(grnForm.bill_amount),
        received_items_embedded: [{
          material_id: grnForm.material_id,
          received_qty: qty,
          is_roll_based: grnForm.is_roll_based,
          location_id: grnForm.location_id || undefined,
          ...(grnForm.is_roll_based && grnForm.roll_number
            ? { rolls: [{ roll_number: grnForm.roll_number, received_weight: qty }] }
            : {}),
        }],
      });
      toast('GRN created (pending inbound QC).');
      setGrnOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleSupplierPayment = async (e) => {
    e.preventDefault();
    try {
      const amt = Number(payForm.amount);
      await api.post('/payments', {
        branch_id: activeBranchId,
        payment_type: 'SUPPLIER_PAYMENT',
        supplier_id: payForm.supplier_id,
        amount: amt,
        payment_mode: payForm.payment_mode,
        allocations_embedded: payForm.grn_id
          ? [{ document_type: 'GRN', document_id: payForm.grn_id, allocated_amount: Number(payForm.allocated_amount || amt) }]
          : [],
      });
      toast('Supplier payment recorded.');
      setPayOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const selectedPo = approvedPos.find((p) => p.po_id === grnForm.po_id);

  const columnsMap = {
    pos: [
      { key: 'po_number', label: 'PO #' },
      { key: 'po_date', label: 'Date', render: (r) => formatDate(r.po_date) },
      { key: 'supplier_id', label: 'Supplier ID' },
      { key: 'total_amount', label: 'Amount', render: (r) => formatINR(r.total_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => (
          <div className="flex gap-1.5">
            {r.status === 'DRAFT' && can('purchase_orders:approve') && (
              <Button size="sm" variant="primary" onClick={() => approvePo(r.po_id)}>Approve</Button>
            )}
            {['DRAFT', 'APPROVED'].includes(r.status) && can('purchase_orders:cancel') && (
              <Button size="sm" variant="dangerOutline" onClick={() => cancelPo(r.po_id)}>Cancel</Button>
            )}
          </div>
        ),
      },
    ],
    grns: [
      { key: 'grn_number', label: 'GRN #' },
      { key: 'received_date', label: 'Date', render: (r) => formatDate(r.received_date) },
      { key: 'po_id', label: 'PO ID' },
      { key: 'supplier_bill_number', label: 'Supplier Bill #' },
      { key: 'bill_amount', label: 'Bill Amount', render: (r) => formatINR(r.bill_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    ],
    outstanding: [
      { key: 'supplier_name', label: 'Supplier' },
      { key: 'total_billed', label: 'Total Billed', render: (r) => formatINR(r.total_billed || 0) },
      { key: 'total_paid', label: 'Paid', render: (r) => formatINR(r.total_paid || 0) },
      { key: 'total_purchase_returns', label: 'Returns', render: (r) => formatINR(r.total_purchase_returns || 0) },
      { key: 'outstanding_balance', label: 'Outstanding', render: (r) => formatINR(r.outstanding_balance || 0) },
    ],
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchase"
        subtitle="Purchase orders, GRN material receipt, and supplier outstanding/payments."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => { load(); loadRefs(); }}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {tab === 'pos' && can('purchase_orders:create') && (
              <Button variant="primary" size="sm" onClick={() => { setPoForm({ supplier_id: suppliers[0]?.supplier_id || '', material_id: materials[0]?.material_id || '', ordered_qty: '', unit_price: '', gst_rate: 12 }); setPoOpen(true); }}><Plus className="w-3.5 h-3.5" /> New PO</Button>
            )}
            {tab === 'grns' && can('grn:create') && (
              <Button variant="primary" size="sm" onClick={() => { setGrnForm({ po_id: approvedPos[0]?.po_id || '', material_id: approvedPos[0]?.items_embedded?.[0]?.material_id || '', received_qty: '', supplier_bill_number: '', supplier_bill_date: new Date().toISOString().slice(0, 10), bill_amount: '', location_id: locations[0]?.location_id || '', is_roll_based: false, roll_number: '' }); setGrnOpen(true); }}><Plus className="w-3.5 h-3.5" /> Create GRN</Button>
            )}
            {tab === 'outstanding' && can('payments:create') && (
              <Button variant="primary" size="sm" onClick={() => { setPayForm({ supplier_id: suppliers[0]?.supplier_id || '', amount: '', payment_mode: 'BANK_TRANSFER', grn_id: '', allocated_amount: '' }); setPayOpen(true); }}><Plus className="w-3.5 h-3.5" /> Record Payment</Button>
            )}
          </div>
        }
      />

      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'pos', label: 'Purchase Orders' }, { id: 'grns', label: 'GRN' }, { id: 'outstanding', label: 'Supplier Outstanding' }]} />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={poOpen} onClose={() => setPoOpen(false)} title="Create Purchase Order">
        <form onSubmit={handleCreatePo} className="space-y-3">
          <Field label="Supplier" required><select className={selectClass} required value={poForm.supplier_id} onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })}><option value="">Select</option>{suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>)}</select></Field>
          <Field label="Raw Material" required><select className={selectClass} required value={poForm.material_id} onChange={(e) => setPoForm({ ...poForm, material_id: e.target.value })}><option value="">Select</option>{materials.map((m) => <option key={m.material_id} value={m.material_id}>{m.material_name}</option>)}</select></Field>
          <Field label="Ordered Qty" required><input type="number" step="0.001" required className={inputClass} value={poForm.ordered_qty} onChange={(e) => setPoForm({ ...poForm, ordered_qty: e.target.value })} /></Field>
          <Field label="Unit Price" required><input type="number" step="0.01" required className={inputClass} value={poForm.unit_price} onChange={(e) => setPoForm({ ...poForm, unit_price: e.target.value })} /></Field>
          <Field label="GST Rate %"><input type="number" step="0.01" className={inputClass} value={poForm.gst_rate} onChange={(e) => setPoForm({ ...poForm, gst_rate: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setPoOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create PO</Button></div>
        </form>
      </Modal>

      <Modal open={grnOpen} onClose={() => setGrnOpen(false)} title="Create GRN (Pending Inbound QC)">
        <form onSubmit={handleCreateGrn} className="space-y-3">
          <Field label="Approved PO" required><select className={selectClass} required value={grnForm.po_id} onChange={(e) => { const p = approvedPos.find((x) => x.po_id === e.target.value); setGrnForm({ ...grnForm, po_id: e.target.value, material_id: p?.items_embedded?.[0]?.material_id || '' }); }}><option value="">Select PO</option>{approvedPos.map((p) => <option key={p.po_id} value={p.po_id}>{p.po_number} ({p.status})</option>)}</select></Field>
          <Field label="Material" required><select className={selectClass} required value={grnForm.material_id} onChange={(e) => setGrnForm({ ...grnForm, material_id: e.target.value })}><option value="">Select</option>{(selectedPo?.items_embedded || []).map((i) => <option key={i.material_id} value={i.material_id}>{i.material_name} (pending: {i.pending_qty})</option>)}</select></Field>
          <Field label="Received Qty" required><input type="number" step="0.001" required className={inputClass} value={grnForm.received_qty} onChange={(e) => setGrnForm({ ...grnForm, received_qty: e.target.value })} /></Field>
          <Field label="Supplier Bill #" required><input className={inputClass} required value={grnForm.supplier_bill_number} onChange={(e) => setGrnForm({ ...grnForm, supplier_bill_number: e.target.value })} /></Field>
          <Field label="Bill Date" required><input type="date" className={inputClass} required value={grnForm.supplier_bill_date} onChange={(e) => setGrnForm({ ...grnForm, supplier_bill_date: e.target.value })} /></Field>
          <Field label="Bill Amount" required><input type="number" step="0.01" className={inputClass} required value={grnForm.bill_amount} onChange={(e) => setGrnForm({ ...grnForm, bill_amount: e.target.value })} /></Field>
          <Field label="Store Location"><select className={selectClass} value={grnForm.location_id} onChange={(e) => setGrnForm({ ...grnForm, location_id: e.target.value })}><option value="">Select</option>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={grnForm.is_roll_based} onChange={(e) => setGrnForm({ ...grnForm, is_roll_based: e.target.checked })} /> Roll-based raw material</label>
          {grnForm.is_roll_based && <Field label="Roll Number" required><input className={inputClass} required value={grnForm.roll_number} onChange={(e) => setGrnForm({ ...grnForm, roll_number: e.target.value })} /></Field>}
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setGrnOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create GRN</Button></div>
        </form>
      </Modal>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Record Supplier Payment">
        <form onSubmit={handleSupplierPayment} className="space-y-3">
          <Field label="Supplier" required><select className={selectClass} required value={payForm.supplier_id} onChange={(e) => setPayForm({ ...payForm, supplier_id: e.target.value })}><option value="">Select</option>{suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>)}</select></Field>
          <Field label="Payment Amount" required><input type="number" step="0.01" required className={inputClass} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></Field>
          <Field label="Mode"><select className={selectClass} value={payForm.payment_mode} onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}><option>BANK_TRANSFER</option><option>UPI</option><option>CASH</option><option>CHEQUE</option><option>CARD</option><option>OTHER</option></select></Field>
          <Field label="Allocate to GRN ID (optional)"><input className={inputClass} value={payForm.grn_id} onChange={(e) => setPayForm({ ...payForm, grn_id: e.target.value })} placeholder="GRN_..." /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setPayOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Save Payment</Button></div>
        </form>
      </Modal>
    </div>
  );
}
