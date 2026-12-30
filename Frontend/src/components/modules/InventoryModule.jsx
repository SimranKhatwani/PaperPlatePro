/**
 * @file Module 5: Inventory & Stock — Raw Materials, Finished Goods, Roll Traceability,
 * Stock Ledger, Stock Locations CRUD, Stock Transfers & Adjustments.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function InventoryModule() {
  const { activeBranchId, branches = [], can, toast } = useAuth();
  const [tab, setTab] = useState('rawMaterials');
  const [rows, setRows] = useState([]);
  const [locations, setLocations] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [finishedGoods, setFinishedGoods] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [locOpen, setLocOpen] = useState(false);
  const [locForm, setLocForm] = useState({ location_name: '', location_code: '', location_type: 'RAW_MATERIAL_STORE', description: '' });

  const [trfOpen, setTrfOpen] = useState(false);
  const [trfForm, setTrfForm] = useState({ from_location_id: '', to_location_id: '', item_type: 'RAW_MATERIAL', item_id: '', quantity: '', roll_id: '' });

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({ location_id: '', item_type: 'RAW_MATERIAL', item_id: '', direction: 'IN', quantity: '' });

  const loadRefs = useCallback(async () => {
    try {
      const [lRes, rmRes, fgRes] = await Promise.all([
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }),
        api.get('/raw-materials', { params: { limit: 100 } }),
        api.get('/finished-goods', { params: { limit: 100 } }),
      ]);
      setLocations(extractItems(lRes));
      setRawMaterials(extractItems(rmRes));
      setFinishedGoods(extractItems(fgRes));
    } catch {
      // handled per tab
    }
  }, [activeBranchId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'rawMaterials') setRows(extractItems(await api.get('/raw-materials', { params })));
      if (tab === 'finishedGoods') setRows(extractItems(await api.get('/finished-goods', { params })));
      if (tab === 'rolls') setRows(extractItems(await api.get('/rolls', { params })));
      if (tab === 'ledger') setRows(extractItems(await api.get('/stock-ledger', { params })));
      if (tab === 'locations') setRows(extractItems(await api.get('/stock-locations', { params })));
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

  const handleCreateLoc = async (e) => {
    e.preventDefault();
    try {
      await api.post('/stock-locations', { branch_id: activeBranchId, ...locForm });
      toast('Stock location created.');
      setLocOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/transfer', {
        branch_id: activeBranchId,
        ...trfForm,
        roll_id: trfForm.roll_id || null,
        quantity: Number(trfForm.quantity),
      });
      toast('Stock transferred atomically.');
      setTrfOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleAdjust = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/adjust', {
        branch_id: activeBranchId,
        ...adjForm,
        quantity: Number(adjForm.quantity),
      });
      toast('Stock adjustment posted to ledger.');
      setAdjOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const materialCode = (id) => {
    const m = rawMaterials.find((x) => x.material_id === id);
    return shortId(id, m?.item_code);
  };
  const productCode = (id) => {
    const p = finishedGoods.find((x) => x.product_id === id);
    return shortId(id, p?.item_code);
  };
  const locationLabel = (id) => {
    const l = locations.find((x) => x.location_id === id);
    return l ? (l.location_code || l.location_name) : shortId(id);
  };
  const branchLabel = (id) => {
    const b = branches.find((x) => x.branch_id === id);
    return b ? (b.branch_code || b.branch_name) : shortId(id);
  };
  const codeBadge = (full, display) => (
    <span className="font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap" title={full || ''}>
      {display}
    </span>
  );

  const columnsMap = {
    rawMaterials: [
      { key: 'item_code', label: 'Code', render: (r) => codeBadge(r.material_id, shortId(r.material_id, r.item_code)) },
      { key: 'material_name', label: 'Raw Material' },
      { key: 'unit', label: 'Unit' },
      { key: 'reorder_level', label: 'Reorder Level' },
      { key: 'current_stock', label: 'Current Stock' },
      { key: 'is_low_stock', label: 'Alert', render: (r) => <StatusText status={r.is_low_stock ? 'LOW' : 'OK'} /> },
    ],
    finishedGoods: [
      { key: 'item_code', label: 'Code', render: (r) => codeBadge(r.product_id, shortId(r.product_id, r.item_code)) },
      { key: 'product_name', label: 'Finished Good' },
      { key: 'size', label: 'Size' },
      { key: 'unit', label: 'Unit' },
      { key: 'current_stock', label: 'Current Stock' },
    ],
    rolls: [
      { key: 'roll_number', label: 'Roll #', render: (r) => codeBadge(r.roll_id, shortId(r.roll_id, r.roll_number)) },
      { key: 'material_id', label: 'Material', render: (r) => codeBadge(r.material_id, materialCode(r.material_id)) },
      { key: 'received_weight', label: 'Received' },
      { key: 'consumed_weight', label: 'Consumed' },
      { key: 'remaining_weight', label: 'Remaining' },
      { key: 'loc', label: 'Current Location', render: (r) => r.current_location?.location_name || r.current_location?.location_code || locationLabel(r.current_location?.location_id) || '—' },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    ],
    ledger: [
      { key: 'transaction_date', label: 'Date', render: (r) => formatDate(r.transaction_date) },
      { key: 'transaction_type', label: 'Type' },
      { key: 'item_type', label: 'Item Type' },
      { key: 'item_id', label: 'Item Code', render: (r) => codeBadge(r.item_id, r.item_type === 'FINISHED_GOOD' ? productCode(r.item_id) : materialCode(r.item_id)) },
      { key: 'location_id', label: 'Location', render: (r) => locationLabel(r.location_id) },
      { key: 'quantity_in', label: 'In' },
      { key: 'quantity_out', label: 'Out' },
      { key: 'balance_qty', label: 'Balance' },
    ],
    locations: [
      { key: 'location_code', label: 'Code', render: (r) => codeBadge(r.location_id, shortId(r.location_id, r.location_code)) },
      { key: 'location_name', label: 'Location Name' },
      { key: 'location_type', label: 'Type' },
      { key: 'branch_id', label: 'Branch', render: (r) => codeBadge(r.branch_id, branchLabel(r.branch_id)) },
      { key: 'is_active', label: 'Status', render: (r) => <StatusText status={r.is_active ? 'ACTIVE' : 'INACTIVE'} /> },
    ],
  };

  const itemsFor = (type) =>
    type === 'RAW_MATERIAL'
      ? rawMaterials.map((m) => ({ id: m.material_id, name: m.material_name }))
      : finishedGoods.map((p) => ({ id: p.product_id, name: p.product_name }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory & Stock"
        subtitle="Immutable stock ledger, roll traceability, locations, transfers, and adjustments."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => { load(); loadRefs(); }}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {can('inventory:transfer') && <Button variant="secondary" size="sm" onClick={() => { setTrfForm({ from_location_id: locations[0]?.location_id || '', to_location_id: locations[1]?.location_id || '', item_type: 'RAW_MATERIAL', item_id: rawMaterials[0]?.material_id || '', quantity: '', roll_id: '' }); setTrfOpen(true); }}><ArrowLeftRight className="w-3.5 h-3.5" /> Transfer</Button>}
            {can('inventory:adjust') && <Button variant="secondary" size="sm" onClick={() => { setAdjForm({ location_id: locations[0]?.location_id || '', item_type: 'RAW_MATERIAL', item_id: rawMaterials[0]?.material_id || '', direction: 'IN', quantity: '' }); setAdjOpen(true); }}><Plus className="w-3.5 h-3.5" /> Adjust</Button>}
            {tab === 'locations' && can('inventory:locations_manage') && <Button variant="primary" size="sm" onClick={() => { setLocForm({ location_name: '', location_code: '', location_type: 'RAW_MATERIAL_STORE', description: '' }); setLocOpen(true); }}><Plus className="w-3.5 h-3.5" /> Add Location</Button>}
          </div>
        }
      />

      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'rawMaterials', label: 'Raw Materials' }, { id: 'finishedGoods', label: 'Finished Goods' }, { id: 'rolls', label: 'Roll Traceability' }, { id: 'ledger', label: 'Stock Ledger' }, { id: 'locations', label: 'Stock Locations' }]} />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={locOpen} onClose={() => setLocOpen(false)} title="Create Stock Location">
        <form onSubmit={handleCreateLoc} className="space-y-3">
          <Field label="Location Name" required><input className={inputClass} required value={locForm.location_name} onChange={(e) => setLocForm({ ...locForm, location_name: e.target.value })} /></Field>
          <Field label="Location Code" required><input className={inputClass} required value={locForm.location_code} onChange={(e) => setLocForm({ ...locForm, location_code: e.target.value })} /></Field>
          <Field label="Type"><select className={selectClass} value={locForm.location_type} onChange={(e) => setLocForm({ ...locForm, location_type: e.target.value })}><option>RAW_MATERIAL_STORE</option><option>WIP</option><option>FINISHED_GOODS_STORE</option><option>QUARANTINE</option><option>SCRAP</option><option>OTHER</option></select></Field>
          <Field label="Description"><input className={inputClass} value={locForm.description} onChange={(e) => setLocForm({ ...locForm, description: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setLocOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Save</Button></div>
        </form>
      </Modal>

      <Modal open={trfOpen} onClose={() => setTrfOpen(false)} title="Transfer Stock">
        <form onSubmit={handleTransfer} className="space-y-3">
          <Field label="From Location" required><select className={selectClass} required value={trfForm.from_location_id} onChange={(e) => setTrfForm({ ...trfForm, from_location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="To Location" required><select className={selectClass} required value={trfForm.to_location_id} onChange={(e) => setTrfForm({ ...trfForm, to_location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="Item Type"><select className={selectClass} value={trfForm.item_type} onChange={(e) => setTrfForm({ ...trfForm, item_type: e.target.value, item_id: '' })}><option value="RAW_MATERIAL">RAW_MATERIAL</option><option value="FINISHED_GOOD">FINISHED_GOOD</option></select></Field>
          <Field label="Item" required><select className={selectClass} required value={trfForm.item_id} onChange={(e) => setTrfForm({ ...trfForm, item_id: e.target.value })}><option value="">Select</option>{itemsFor(trfForm.item_type).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
          <Field label="Quantity" required><input type="number" step="0.001" required className={inputClass} value={trfForm.quantity} onChange={(e) => setTrfForm({ ...trfForm, quantity: e.target.value })} /></Field>
          <Field label="Roll ID (optional)"><input className={inputClass} value={trfForm.roll_id} onChange={(e) => setTrfForm({ ...trfForm, roll_id: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setTrfOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Transfer</Button></div>
        </form>
      </Modal>

      <Modal open={adjOpen} onClose={() => setAdjOpen(false)} title="Stock Adjustment">
        <form onSubmit={handleAdjust} className="space-y-3">
          <Field label="Location" required><select className={selectClass} required value={adjForm.location_id} onChange={(e) => setAdjForm({ ...adjForm, location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="Item Type"><select className={selectClass} value={adjForm.item_type} onChange={(e) => setAdjForm({ ...adjForm, item_type: e.target.value, item_id: '' })}><option value="RAW_MATERIAL">RAW_MATERIAL</option><option value="FINISHED_GOOD">FINISHED_GOOD</option></select></Field>
          <Field label="Item" required><select className={selectClass} required value={adjForm.item_id} onChange={(e) => setAdjForm({ ...adjForm, item_id: e.target.value })}><option value="">Select</option>{itemsFor(adjForm.item_type).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
          <Field label="Direction"><select className={selectClass} value={adjForm.direction} onChange={(e) => setAdjForm({ ...adjForm, direction: e.target.value })}><option value="IN">IN (Add)</option><option value="OUT">OUT (Deduct)</option></select></Field>
          <Field label="Quantity" required><input type="number" step="0.001" required className={inputClass} value={adjForm.quantity} onChange={(e) => setAdjForm({ ...adjForm, quantity: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setAdjOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Post Adjustment</Button></div>
        </form>
      </Modal>
    </div>
  );
}
