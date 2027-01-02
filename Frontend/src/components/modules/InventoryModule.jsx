/**
 * @file Module 5: Inventory & Stock — Raw Materials, Finished Goods, Roll Traceability,
 * Stock Ledger, Stock Locations CRUD, Stock Transfers & Adjustments.
 * Includes Edit and Delete (or safe ledger reversal) actions across all 5 tabs.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, Eye, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function InventoryModule() {
  const { activeBranchId, branches = [], can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('rawMaterials');
  const [rows, setRows] = useState([]);
  const [locations, setLocations] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [finishedGoods, setFinishedGoods] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Location create / edit modal
  const [locOpen, setLocOpen] = useState(false);
  const [editingLocId, setEditingLocId] = useState(null);
  const [locForm, setLocForm] = useState({ location_name: '', location_code: '', location_type: 'RAW_MATERIAL_STORE', description: '', is_active: true });

  // Raw material edit modal
  const [rmOpen, setRmOpen] = useState(false);
  const [editingRmId, setEditingRmId] = useState(null);
  const [rmForm, setRmForm] = useState({ material_name: '', unit: 'KG', reorder_level: 0, is_active: true });

  // Finished good edit modal
  const [fgOpen, setFgOpen] = useState(false);
  const [editingFgId, setEditingFgId] = useState(null);
  const [fgForm, setFgForm] = useState({ product_name: '', size: '', unit: 'PCS', is_active: true });

  // Roll create / view / edit modals
  const [rollOpen, setRollOpen] = useState(false);
  const [editingRollId, setEditingRollId] = useState(null);
  const [rollForm, setRollForm] = useState({ roll_number: '', received_weight: '', status: 'AVAILABLE' });
  const [viewRoll, setViewRoll] = useState(null);
  const [addRollOpen, setAddRollOpen] = useState(false);
  const [addRollSaving, setAddRollSaving] = useState(false);
  const [addRollForm, setAddRollForm] = useState({
    traceability_code: 'ROLL-001',
    roll_number: '',
    material_id: '',
    supplier_id: '',
    grn_id: '',
    batch_lot_no: '',
    received_date: new Date().toISOString().slice(0, 10),
    location_id: '',
    width_in: '',
    length_m: '',
    gross_weight: '',
    net_weight: '',
    gsm_avg: '',
    status: 'AVAILABLE',
    notes: '',
    is_active: true,
  });

  // Transfer & Adjust modals
  const [trfOpen, setTrfOpen] = useState(false);
  const [trfForm, setTrfForm] = useState({ from_location_id: '', to_location_id: '', item_type: 'RAW_MATERIAL', item_id: '', quantity: '', roll_id: '' });

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({ location_id: '', item_type: 'RAW_MATERIAL', item_id: '', direction: 'IN', quantity: '' });

  const loadRefs = useCallback(async () => {
    try {
      const [lRes, rmRes, fgRes, sRes] = await Promise.all([
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }),
        api.get('/raw-materials', { params: { limit: 100 } }),
        api.get('/finished-goods', { params: { limit: 100 } }),
        api.get('/suppliers', { params: { limit: 100 } }),
      ]);
      setLocations(extractItems(lRes));
      setRawMaterials(extractItems(rmRes));
      setFinishedGoods(extractItems(fgRes));
      setSuppliers(extractItems(sRes));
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
    const onDataChanged = () => {
      load();
      loadRefs();
    };
    window.addEventListener('paperflow:data-changed', onDataChanged);
    return () => window.removeEventListener('paperflow:data-changed', onDataChanged);
  }, [load, loadRefs]);

  // ---------------- Location CRUD ----------------
  const openCreateLoc = () => {
    setEditingLocId(null);
    setLocForm({ location_name: '', location_code: '', location_type: 'RAW_MATERIAL_STORE', description: '', is_active: true });
    setLocOpen(true);
  };

  const openEditLoc = (r) => {
    setEditingLocId(r.location_id);
    setLocForm({
      location_name: r.location_name || '',
      location_code: r.location_code || '',
      location_type: r.location_type || 'RAW_MATERIAL_STORE',
      description: r.description || '',
      is_active: r.is_active !== false,
    });
    setLocOpen(true);
  };

  const handleSaveLoc = async (e) => {
    e.preventDefault();
    try {
      if (editingLocId) {
        await api.put(`/stock-locations/${editingLocId}`, {
          location_name: locForm.location_name,
          location_type: locForm.location_type,
          description: locForm.description,
          is_active: locForm.is_active,
        });
        toast('Stock location updated.');
      } else {
        await api.post('/stock-locations', { branch_id: activeBranchId, ...locForm });
        toast('Stock location created.');
      }
      setLocOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDeleteLoc = async (r) => {
    const ok = await askConfirm({
      title: 'Delete Stock Location?',
      message: `Delete "${r.location_name}"? Locations with stock ledger history cannot be deleted (deactivate instead).`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/stock-locations/${r.location_id}`);
      toast('Stock location deleted.');
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // ---------------- Raw Material Edit / Delete ----------------
  const openEditRm = (r) => {
    setEditingRmId(r.material_id);
    setRmForm({
      material_name: r.material_name || '',
      unit: r.unit || 'KG',
      reorder_level: r.reorder_level ?? 0,
      is_active: r.is_active !== false,
    });
    setRmOpen(true);
  };

  const handleSaveRm = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/raw-materials/${editingRmId}`, {
        material_name: rmForm.material_name,
        unit: rmForm.unit,
        reorder_level: Number(rmForm.reorder_level || 0),
        is_active: rmForm.is_active,
      });
      toast('Raw material updated.');
      setRmOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDeleteRm = async (r) => {
    const ok = await askConfirm({
      title: 'Delete Raw Material?',
      message: `Remove "${r.material_name}" from inventory master?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/raw-materials/${r.material_id}`);
      toast('Raw material removed.');
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // ---------------- Finished Good Edit / Delete ----------------
  const openEditFg = (r) => {
    setEditingFgId(r.product_id);
    setFgForm({
      product_name: r.product_name || '',
      size: r.size || '',
      unit: r.unit || 'PCS',
      is_active: r.is_active !== false,
    });
    setFgOpen(true);
  };

  const handleSaveFg = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/finished-goods/${editingFgId}`, {
        product_name: fgForm.product_name,
        size: fgForm.size,
        unit: fgForm.unit,
        is_active: fgForm.is_active,
      });
      toast('Finished good updated.');
      setFgOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDeleteFg = async (r) => {
    const ok = await askConfirm({
      title: 'Delete Finished Good?',
      message: `Remove "${r.product_name}" from inventory master?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/finished-goods/${r.product_id}`);
      toast('Finished good removed.');
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // ---------------- Roll Edit / Delete ----------------
  const openEditRoll = (r) => {
    setEditingRollId(r.roll_id);
    setRollForm({
      roll_number: r.roll_number || '',
      received_weight: r.received_weight ?? '',
      status: r.status || 'AVAILABLE',
    });
    setRollOpen(true);
  };

  const handleSaveRoll = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/rolls/${editingRollId}`, {
        roll_number: rollForm.roll_number,
        received_weight: Number(rollForm.received_weight),
        status: rollForm.status,
      });
      toast('Roll updated.');
      setRollOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDeleteRoll = async (r) => {
    const ok = await askConfirm({
      title: 'Delete Roll?',
      message: `Delete roll "${r.roll_number}"? Consumed rolls cannot be deleted.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/rolls/${r.roll_id}`);
      toast('Roll deleted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // ---------------- Transfer / Adjust / Ledger Reversal ----------------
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
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const openAdjustFromLedger = (r) => {
    setAdjForm({
      location_id: r.location_id || locations[0]?.location_id || '',
      item_type: r.item_type || 'RAW_MATERIAL',
      item_id: r.item_id || '',
      direction: Number(r.quantity_in || 0) > 0 ? 'OUT' : 'IN',
      quantity: String(Number(r.quantity_in || 0) || Number(r.quantity_out || 0) || ''),
    });
    setAdjOpen(true);
  };

  const handleReverseLedger = async (r) => {
    const qtyIn = Number(r.quantity_in || 0);
    const qtyOut = Number(r.quantity_out || 0);
    const qty = qtyIn > 0 ? qtyIn : qtyOut;
    if (qty <= 0) return;
    const direction = qtyIn > 0 ? 'OUT' : 'IN';
    const ok = await askConfirm({
      title: 'Reverse Stock Entry?',
      message: `The stock ledger is immutable. This will post a compensating ${direction} adjustment of ${qty} to cancel this entry's stock effect.`,
      confirmLabel: 'Reverse Entry',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.post('/inventory/adjust', {
        branch_id: r.branch_id || activeBranchId,
        location_id: r.location_id,
        item_type: r.item_type,
        item_id: r.item_id,
        direction,
        quantity: qty,
      });
      toast('Compensating reversal posted to stock ledger.');
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const openAddRoll = (preselectedMaterialId = '') => {
    const rollUnitMats = rawMaterials.filter((m) => String(m.unit || '').toUpperCase() === 'ROLL');
    const defaultMat = preselectedMaterialId || rollUnitMats[0]?.material_id || rawMaterials[0]?.material_id || '';
    const realRollCount = tab === 'rolls' ? rows.filter((r) => !r._isVirtualMaterial).length : 0;
    const nextCode = `ROLL-${String(realRollCount + 1).padStart(3, '0')}`;
    setAddRollForm({
      traceability_code: nextCode,
      roll_number: '',
      material_id: defaultMat,
      supplier_id: '',
      grn_id: '',
      batch_lot_no: '',
      received_date: new Date().toISOString().slice(0, 10),
      location_id: locations[0]?.location_id || '',
      width_in: '',
      length_m: '',
      gross_weight: '',
      net_weight: '',
      gsm_avg: '',
      status: 'AVAILABLE',
      notes: '',
      is_active: true,
    });
    setAddRollOpen(true);
  };

  const handleCreateRoll = async (e) => {
    e.preventDefault();
    const net = Number(addRollForm.net_weight);
    const gross = addRollForm.gross_weight !== '' ? Number(addRollForm.gross_weight) : net;
    if (!Number.isFinite(net) || net <= 0) {
      toast('Net weight must be greater than zero.', 'error');
      return;
    }
    if (Number.isFinite(gross) && gross > 0 && net > gross) {
      toast(`Net weight (${net} KG) cannot exceed Gross weight (${gross} KG).`, 'error');
      return;
    }
    setAddRollSaving(true);
    try {
      await api.post('/rolls', {
        branch_id: activeBranchId,
        traceability_code: addRollForm.traceability_code,
        roll_number: addRollForm.roll_number.trim(),
        material_id: addRollForm.material_id,
        supplier_id: addRollForm.supplier_id || null,
        grn_id: addRollForm.grn_id.trim() || 'MANUAL',
        batch_lot_no: addRollForm.batch_lot_no.trim(),
        received_date: addRollForm.received_date,
        location_id: addRollForm.location_id,
        width_in: addRollForm.width_in,
        length_m: addRollForm.length_m,
        gross_weight: gross,
        net_weight: net,
        gsm_avg: addRollForm.gsm_avg,
        status: addRollForm.status,
        notes: addRollForm.notes.trim(),
        is_active: addRollForm.is_active,
      });
      toast('Roll added and stock posted to ledger.');
      setAddRollOpen(false);
      await Promise.all([load(), loadRefs()]);
    } catch (err) {
      toast(err.message || 'Failed to add roll.', 'error');
    } finally {
      setAddRollSaving(false);
    }
  };

  // ---------------- Display Helpers ----------------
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

  const actionButtons = (onEdit, onDelete, editTitle = 'Edit', deleteTitle = 'Delete') => (
    <div className="flex items-center gap-1">
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          title={editTitle}
          className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
        >
          <Pencil className="w-3 h-3 text-[#2F6F5E]" /> Edit
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          title={deleteTitle}
          className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 cursor-pointer whitespace-nowrap"
        >
          <Trash2 className="w-3 h-3" /> Delete
        </button>
      )}
    </div>
  );

  const columnsMap = {
    rawMaterials: [
      { key: 'item_code', label: 'Code', render: (r) => codeBadge(r.material_id, shortId(r.material_id, r.item_code)) },
      { key: 'material_name', label: 'Raw Material' },
      { key: 'unit', label: 'Unit' },
      { key: 'reorder_level', label: 'Reorder Level', render: (r) => <span className="tabular-nums whitespace-nowrap">{r.reorder_level ?? 0} <span className="text-[11.5px] font-semibold text-[#174236]">{r.unit || ''}</span></span> },
      { key: 'current_stock', label: 'Current Stock', render: (r) => <span className="font-bold tabular-nums whitespace-nowrap">{r.current_stock ?? 0} <span className="text-[11.5px] font-semibold text-[#174236]">{r.unit || ''}</span></span> },
      { key: 'is_low_stock', label: 'Alert', render: (r) => <StatusText status={r.is_low_stock ? 'LOW' : 'OK'} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          actionButtons(
            can('raw_materials:update') ? () => openEditRm(r) : null,
            can('raw_materials:delete') ? () => handleDeleteRm(r) : null
          ),
      },
    ],
    finishedGoods: [
      { key: 'item_code', label: 'Code', render: (r) => codeBadge(r.product_id, shortId(r.product_id, r.item_code)) },
      { key: 'product_name', label: 'Finished Good' },
      { key: 'size', label: 'Size' },
      { key: 'unit', label: 'Unit' },
      { key: 'current_stock', label: 'Current Stock' },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          actionButtons(
            can('finished_goods:update') ? () => openEditFg(r) : null,
            can('finished_goods:delete') ? () => handleDeleteFg(r) : null
          ),
      },
    ],
    rolls: [
      {
        key: 'roll_number',
        label: 'Roll #',
        render: (r) => r._isVirtualMaterial
          ? <span className="font-mono text-[12px] text-slate-400 italic">No roll yet</span>
          : codeBadge(r.roll_id, shortId(r.roll_id, r.traceability_code || r.roll_number)),
      },
      {
        key: 'material_id',
        label: 'Material',
        render: (r) => {
          const mat = rawMaterials.find((m) => m.material_id === r.material_id);
          return (
            <div className="leading-tight">
              {codeBadge(r.material_id, materialCode(r.material_id))}
              {mat?.material_name && <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{mat.material_name}</div>}
            </div>
          );
        },
      },
      { key: 'received_weight', label: 'Received (KG)', render: (r) => r._isVirtualMaterial ? '—' : `${r.received_weight ?? 0}` },
      { key: 'consumed_weight', label: 'Consumed', render: (r) => r._isVirtualMaterial ? '—' : `${r.consumed_weight ?? 0}` },
      { key: 'remaining_weight', label: 'Remaining', render: (r) => r._isVirtualMaterial ? '—' : `${r.remaining_weight ?? 0}` },
      { key: 'loc', label: 'Current Location', render: (r) => r._isVirtualMaterial ? '—' : (r.current_location?.location_name || r.current_location?.location_code || locationLabel(r.current_location?.location_id) || '—') },
      {
        key: 'status',
        label: 'Status',
        render: (r) => r._isVirtualMaterial
          ? <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">Unit: ROLL</span>
          : <StatusText status={r.status} />,
      },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => r._isVirtualMaterial ? (
          can('inventory:adjust') ? (
            <button
              type="button"
              onClick={() => openAddRoll(r.material_id)}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3" /> Add Roll
            </button>
          ) : '—'
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setViewRoll(r)}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
            </button>
            {actionButtons(
              can('inventory:adjust') ? () => openEditRoll(r) : null,
              can('inventory:adjust') ? () => handleDeleteRoll(r) : null
            )}
          </div>
        ),
      },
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
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          actionButtons(
            can('inventory:adjust') ? () => openAdjustFromLedger(r) : null,
            can('inventory:adjust') ? () => handleReverseLedger(r) : null,
            'Adjust Stock',
            'Reverse Entry'
          ),
      },
    ],
    locations: [
      { key: 'location_code', label: 'Code', render: (r) => codeBadge(r.location_id, shortId(r.location_id, r.location_code)) },
      { key: 'location_name', label: 'Location Name' },
      { key: 'location_type', label: 'Type' },
      { key: 'branch_id', label: 'Branch', render: (r) => codeBadge(r.branch_id, branchLabel(r.branch_id)) },
      { key: 'is_active', label: 'Status', render: (r) => <StatusText status={r.is_active ? 'ACTIVE' : 'INACTIVE'} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          actionButtons(
            can('inventory:locations_manage') ? () => openEditLoc(r) : null,
            can('inventory:locations_manage') ? () => handleDeleteLoc(r) : null
          ),
      },
    ],
  };

  const itemsFor = (type) =>
    type === 'RAW_MATERIAL'
      ? rawMaterials.map((m) => ({ id: m.material_id, name: `${shortId(m.material_id, m.item_code)} — ${m.material_name}` }))
      : finishedGoods.map((p) => ({ id: p.product_id, name: `${shortId(p.product_id, p.item_code)} — ${p.product_name}` }));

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
            {tab === 'rolls' && can('inventory:adjust') && <Button variant="primary" size="sm" onClick={() => openAddRoll()}><Plus className="w-3.5 h-3.5" /> Add Roll</Button>}
            {tab === 'locations' && can('inventory:locations_manage') && <Button variant="primary" size="sm" onClick={openCreateLoc}><Plus className="w-3.5 h-3.5" /> Add Location</Button>}
          </div>
        }
      />

      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'rawMaterials', label: 'Raw Materials' }, { id: 'finishedGoods', label: 'Finished Goods' }, { id: 'rolls', label: 'Roll Traceability' }, { id: 'ledger', label: 'Stock Ledger' }, { id: 'locations', label: 'Stock Locations' }]} />
      <LiveTable
        columns={columnsMap[tab]}
        rows={
          tab === 'rolls'
            ? [
                ...rows,
                ...rawMaterials
                  .filter(
                    (m) =>
                      String(m.unit || '').toUpperCase() === 'ROLL' &&
                      !rows.some((r) => r.material_id === m.material_id)
                  )
                  .map((m) => ({
                    roll_id: `MAT-ROLL-${m.material_id}`,
                    material_id: m.material_id,
                    _isVirtualMaterial: true,
                  })),
              ]
            : rows
        }
        loading={loading}
        error={error}
        onRefresh={load}
      />

      {/* Create / Edit Stock Location Modal */}
      <Modal open={locOpen} onClose={() => setLocOpen(false)} title={editingLocId ? 'Edit Stock Location' : 'Create Stock Location'}>
        <form onSubmit={handleSaveLoc} className="space-y-3">
          <Field label="Location Name" required><input className={inputClass} required value={locForm.location_name} onChange={(e) => setLocForm({ ...locForm, location_name: e.target.value })} /></Field>
          {!editingLocId && (
            <Field label="Location Code" required><input className={inputClass} required value={locForm.location_code} onChange={(e) => setLocForm({ ...locForm, location_code: e.target.value.toUpperCase() })} /></Field>
          )}
          <Field label="Type"><select className={selectClass} value={locForm.location_type} onChange={(e) => setLocForm({ ...locForm, location_type: e.target.value })}><option>RAW_MATERIAL_STORE</option><option>WIP</option><option>FINISHED_GOODS_STORE</option><option>QUARANTINE</option><option>SCRAP</option><option>OTHER</option></select></Field>
          <Field label="Description"><input className={inputClass} value={locForm.description} onChange={(e) => setLocForm({ ...locForm, description: e.target.value })} /></Field>
          {editingLocId && (
            <label className="inline-flex items-center gap-2 text-[13.5px] font-medium text-slate-700 cursor-pointer pt-1">
              <input type="checkbox" className="accent-[#1E5345] w-4 h-4 rounded" checked={locForm.is_active} onChange={(e) => setLocForm({ ...locForm, is_active: e.target.checked })} />
              Active location
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setLocOpen(false)}>Cancel</Button><Button variant="primary" type="submit">{editingLocId ? 'Update' : 'Save'}</Button></div>
        </form>
      </Modal>

      {/* Edit Raw Material Modal */}
      <Modal open={rmOpen} onClose={() => setRmOpen(false)} title="Edit Raw Material">
        <form onSubmit={handleSaveRm} className="space-y-3">
          <Field label="Material Name" required><input className={inputClass} required value={rmForm.material_name} onChange={(e) => setRmForm({ ...rmForm, material_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Unit" required><input className={inputClass} required value={rmForm.unit} onChange={(e) => setRmForm({ ...rmForm, unit: e.target.value.toUpperCase() })} /></Field>
            <Field label="Reorder Level"><input type="number" min="0" step="0.01" className={inputClass} value={rmForm.reorder_level} onChange={(e) => setRmForm({ ...rmForm, reorder_level: e.target.value })} /></Field>
          </div>
          <label className="inline-flex items-center gap-2 text-[13.5px] font-medium text-slate-700 cursor-pointer pt-1">
            <input type="checkbox" className="accent-[#1E5345] w-4 h-4 rounded" checked={rmForm.is_active} onChange={(e) => setRmForm({ ...rmForm, is_active: e.target.checked })} />
            Active raw material
          </label>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setRmOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Update</Button></div>
        </form>
      </Modal>

      {/* Edit Finished Good Modal */}
      <Modal open={fgOpen} onClose={() => setFgOpen(false)} title="Edit Finished Good">
        <form onSubmit={handleSaveFg} className="space-y-3">
          <Field label="Product Name" required><input className={inputClass} required value={fgForm.product_name} onChange={(e) => setFgForm({ ...fgForm, product_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Size"><input className={inputClass} value={fgForm.size} onChange={(e) => setFgForm({ ...fgForm, size: e.target.value })} /></Field>
            <Field label="Unit" required><input className={inputClass} required value={fgForm.unit} onChange={(e) => setFgForm({ ...fgForm, unit: e.target.value.toUpperCase() })} /></Field>
          </div>
          <label className="inline-flex items-center gap-2 text-[13.5px] font-medium text-slate-700 cursor-pointer pt-1">
            <input type="checkbox" className="accent-[#1E5345] w-4 h-4 rounded" checked={fgForm.is_active} onChange={(e) => setFgForm({ ...fgForm, is_active: e.target.checked })} />
            Active finished good
          </label>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setFgOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Update</Button></div>
        </form>
      </Modal>

      {/* Add New Roll (Manual Intake) Modal */}
      <Modal
        open={addRollOpen}
        onClose={() => setAddRollOpen(false)}
        title="Add New Roll (Manual Intake)"
        width="max-w-3xl"
      >
        <form onSubmit={handleCreateRoll} className="space-y-4">
          <p className="text-[12.5px] text-slate-500 -mt-2">
            Saving a manual roll posts an atomic raw material stock intake (Net Weight in KG).
          </p>

          {/* Section 1: Roll Identification */}
          <div className="space-y-3 border-t border-[#E6ECE9] pt-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#174236]">Roll Identification</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Traceability Code">
                <input
                  className={`${inputClass} bg-[#F4F8F6] font-mono font-bold text-[#174236]`}
                  readOnly
                  value={addRollForm.traceability_code}
                />
              </Field>
              <Field label="Roll No." required>
                <input
                  className={inputClass}
                  required
                  placeholder="E.G. R-1045-01"
                  value={addRollForm.roll_number}
                  onChange={(e) => setAddRollForm({ ...addRollForm, roll_number: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Raw Material (Paper Roll)" required>
              <select
                className={selectClass}
                required
                value={addRollForm.material_id}
                onChange={(e) => setAddRollForm({ ...addRollForm, material_id: e.target.value })}
              >
                <option value="">Select raw material...</option>
                {rawMaterials.map((m) => (
                  <option key={m.material_id} value={m.material_id}>
                    {shortId(m.material_id, m.item_code)} — {m.material_name} ({m.unit})
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Supplier">
                <select
                  className={selectClass}
                  value={addRollForm.supplier_id}
                  onChange={(e) => setAddRollForm({ ...addRollForm, supplier_id: e.target.value })}
                >
                  <option value="">Select supplier (optional)...</option>
                  {suppliers.map((s) => (
                    <option key={s.supplier_id} value={s.supplier_id}>
                      {shortId(s.supplier_id, s.supplier_code)} — {s.supplier_name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="GRN No.">
                <input
                  className={inputClass}
                  placeholder="OPTIONAL REF"
                  value={addRollForm.grn_id}
                  onChange={(e) => setAddRollForm({ ...addRollForm, grn_id: e.target.value })}
                />
              </Field>
              <Field label="Batch / Lot No.">
                <input
                  className={inputClass}
                  placeholder="Optional lot"
                  value={addRollForm.batch_lot_no}
                  onChange={(e) => setAddRollForm({ ...addRollForm, batch_lot_no: e.target.value })}
                />
              </Field>
            </div>
          </div>

          {/* Section 2: Receipt */}
          <div className="space-y-3 border-t border-[#E6ECE9] pt-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#174236]">Receipt</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Received Date" required>
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={addRollForm.received_date}
                  onChange={(e) => setAddRollForm({ ...addRollForm, received_date: e.target.value })}
                />
              </Field>
              <Field label="Location / Warehouse" required>
                <select
                  className={selectClass}
                  required
                  value={addRollForm.location_id}
                  onChange={(e) => setAddRollForm({ ...addRollForm, location_id: e.target.value })}
                >
                  <option value="">Select warehouse / godown...</option>
                  {locations.map((l) => (
                    <option key={l.location_id} value={l.location_id}>
                      {l.location_code ? `${l.location_code} — ` : ''}{l.location_name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>

          {/* Section 3: Roll Specification */}
          <div className="space-y-3 border-t border-[#E6ECE9] pt-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#174236]">Roll Specification</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Width (IN)">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 24"
                  className={inputClass}
                  value={addRollForm.width_in}
                  onChange={(e) => setAddRollForm({ ...addRollForm, width_in: e.target.value })}
                />
              </Field>
              <Field label="Length (M)">
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="50000"
                  placeholder="0.001-50,000"
                  className={inputClass}
                  value={addRollForm.length_m}
                  onChange={(e) => setAddRollForm({ ...addRollForm, length_m: e.target.value })}
                />
              </Field>
              <Field label="Gross Weight (KG)" required>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="10000"
                  required
                  placeholder="Max 10,000"
                  className={inputClass}
                  value={addRollForm.gross_weight}
                  onChange={(e) => setAddRollForm({ ...addRollForm, gross_weight: e.target.value })}
                />
              </Field>
              <Field
                label="Net Weight (KG)"
                required
                hint={addRollForm.gross_weight ? `≤ ${addRollForm.gross_weight} KG (G.W.)` : '≤ Gross Weight'}
              >
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max={addRollForm.gross_weight ? Number(addRollForm.gross_weight) : 10000}
                  required
                  placeholder="≤ G.W."
                  className={inputClass}
                  value={addRollForm.net_weight}
                  onChange={(e) => setAddRollForm({ ...addRollForm, net_weight: e.target.value })}
                />
              </Field>
              <Field label="GSM / Average">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="e.g. 120.5"
                  className={inputClass}
                  value={addRollForm.gsm_avg}
                  onChange={(e) => setAddRollForm({ ...addRollForm, gsm_avg: e.target.value })}
                />
              </Field>
              <Field label="Condition Status">
                <select
                  className={selectClass}
                  value={addRollForm.status}
                  onChange={(e) => setAddRollForm({ ...addRollForm, status: e.target.value })}
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="PENDING_QC">Pending QC</option>
                  <option value="PARTIALLY_CONSUMED">Partially Consumed</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="RETURNED">Returned</option>
                </select>
              </Field>
            </div>
            <Field label="Notes">
              <textarea
                rows={2}
                placeholder="Optional notes or remarks..."
                className={`${inputClass} h-auto py-2 resize-none`}
                value={addRollForm.notes}
                onChange={(e) => setAddRollForm({ ...addRollForm, notes: e.target.value })}
              />
            </Field>
            <label className="inline-flex items-center gap-2 text-[13px] font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="accent-[#174236] w-4 h-4 rounded"
                checked={addRollForm.is_active}
                onChange={(e) => setAddRollForm({ ...addRollForm, is_active: e.target.checked })}
              />
              Record Active
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setAddRollOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={addRollSaving}>
              {addRollSaving ? 'Saving...' : 'Save Roll & Post Stock'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* View Roll Detail Modal */}
      <Modal
        open={Boolean(viewRoll)}
        onClose={() => setViewRoll(null)}
        title={`Roll Details — ${viewRoll ? shortId(viewRoll.roll_id, viewRoll.traceability_code || viewRoll.roll_number) : ''}`}
        width="max-w-xl"
      >
        {viewRoll && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[12.5px]">
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Traceability Code</p><p className="font-mono font-bold text-[#174236] mt-0.5">{viewRoll.traceability_code || '—'}</p></div>
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Roll No.</p><p className="font-mono font-bold text-[#0F1E36] mt-0.5">{viewRoll.roll_number}</p></div>
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewRoll.status} /></div></div>
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Material</p><p className="font-semibold text-slate-700 mt-0.5">{materialCode(viewRoll.material_id)}</p></div>
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Gross Weight</p><p className="font-semibold text-slate-700 mt-0.5 tabular-nums">{viewRoll.gross_weight || viewRoll.received_weight || 0} KG</p></div>
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Net / Received</p><p className="font-bold text-[#174236] mt-0.5 tabular-nums">{viewRoll.received_weight ?? 0} KG</p></div>
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Consumed</p><p className="font-semibold text-slate-700 mt-0.5 tabular-nums">{viewRoll.consumed_weight ?? 0} KG</p></div>
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Remaining</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{viewRoll.remaining_weight ?? 0} KG</p></div>
              <div><p className="text-[10.5px] font-bold uppercase text-slate-400">GRN Ref</p><p className="font-mono text-slate-700 mt-0.5">{viewRoll.grn_id || '—'}</p></div>
              {viewRoll.width_in != null && <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Width</p><p className="font-semibold text-slate-700 mt-0.5">{viewRoll.width_in} in</p></div>}
              {viewRoll.length_m != null && <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Length</p><p className="font-semibold text-slate-700 mt-0.5">{viewRoll.length_m} m</p></div>}
              {viewRoll.gsm_avg != null && <div><p className="text-[10.5px] font-bold uppercase text-slate-400">GSM / Avg</p><p className="font-semibold text-slate-700 mt-0.5">{viewRoll.gsm_avg}</p></div>}
              {viewRoll.batch_lot_no && <div><p className="text-[10.5px] font-bold uppercase text-slate-400">Batch / Lot</p><p className="font-semibold text-slate-700 mt-0.5">{viewRoll.batch_lot_no}</p></div>}
            </div>
            {viewRoll.notes && (
              <div className="text-[12.5px] text-slate-600 bg-[#FAFCFB] border border-[#DCE5E1] rounded-lg px-3.5 py-2.5">
                <span className="font-bold text-[#174236]">Notes: </span>{viewRoll.notes}
              </div>
            )}
            <div className="flex justify-end gap-2">
              {can('inventory:adjust') && (
                <Button size="sm" variant="primary" onClick={() => { setViewRoll(null); openEditRoll(viewRoll); }}>
                  <Pencil className="w-3.5 h-3.5" /> Edit Roll
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setViewRoll(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Roll Modal */}
      <Modal open={rollOpen} onClose={() => setRollOpen(false)} title="Edit Roll">
        <form onSubmit={handleSaveRoll} className="space-y-3">
          <Field label="Roll Number" required><input className={inputClass} required value={rollForm.roll_number} onChange={(e) => setRollForm({ ...rollForm, roll_number: e.target.value })} /></Field>
          <Field label="Received Weight" required><input type="number" step="0.001" min="0" required className={inputClass} value={rollForm.received_weight} onChange={(e) => setRollForm({ ...rollForm, received_weight: e.target.value })} /></Field>
          <Field label="Status">
            <select className={selectClass} value={rollForm.status} onChange={(e) => setRollForm({ ...rollForm, status: e.target.value })}>
              <option value="PENDING_QC">PENDING_QC</option>
              <option value="AVAILABLE">AVAILABLE</option>
              <option value="PARTIALLY_CONSUMED">PARTIALLY_CONSUMED</option>
              <option value="CONSUMED">CONSUMED</option>
              <option value="REJECTED">REJECTED</option>
              <option value="RETURNED">RETURNED</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setRollOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Update</Button></div>
        </form>
      </Modal>

      {/* Transfer Stock Modal */}
      <Modal open={trfOpen} onClose={() => setTrfOpen(false)} title="Transfer Stock">
        <form onSubmit={handleTransfer} className="space-y-3">
          <Field label="From Location" required><select className={selectClass} required value={trfForm.from_location_id} onChange={(e) => setTrfForm({ ...trfForm, from_location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="To Location" required><select className={selectClass} required value={trfForm.to_location_id} onChange={(e) => setTrfForm({ ...trfForm, to_location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="Item Type"><select className={selectClass} value={trfForm.item_type} onChange={(e) => setTrfForm({ ...trfForm, item_type: e.target.value, item_id: '' })}><option value="RAW_MATERIAL">RAW_MATERIAL</option><option value="FINISHED_GOOD">FINISHED_GOOD</option></select></Field>
          <Field label="Item" required><select className={selectClass} required value={trfForm.item_id} onChange={(e) => setTrfForm({ ...trfForm, item_id: e.target.value })}><option value="">Select</option>{itemsFor(trfForm.item_type).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
          <Field
            label="Quantity"
            required
            hint={(() => {
              const list = trfForm.item_type === 'RAW_MATERIAL' ? rawMaterials : finishedGoods;
              const item = list.find((x) => (x.material_id || x.product_id) === trfForm.item_id);
              const stock = Number(item?.current_stock || 0);
              return stock > 0 ? `Max available: ${stock} ${item?.unit || ''}` : undefined;
            })()}
          >
            <input
              type="number"
              step="0.001"
              min="0.001"
              max={(() => {
                const list = trfForm.item_type === 'RAW_MATERIAL' ? rawMaterials : finishedGoods;
                const item = list.find((x) => (x.material_id || x.product_id) === trfForm.item_id);
                const stock = Number(item?.current_stock || 0);
                return stock > 0 ? stock : undefined;
              })()}
              required
              className={inputClass}
              value={trfForm.quantity}
              onChange={(e) => setTrfForm({ ...trfForm, quantity: e.target.value })}
            />
          </Field>
          <Field label="Roll ID (optional)"><input className={inputClass} value={trfForm.roll_id} onChange={(e) => setTrfForm({ ...trfForm, roll_id: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setTrfOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Transfer</Button></div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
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
