/**
 * @file Module 2: Master Data — Customers, Suppliers, Raw Materials, Finished Goods (+ embedded BOM).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, sanitizePhone, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';

export function MasterDataModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('customers');
  const [rows, setRows] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({});
  const [bomModal, setBomModal] = useState(null);
  const [bomForm, setBomForm] = useState({ material_id: '', quantity_per_unit: '', unit: 'KG', wastage_percent: 0 });

  const endpointMap = {
    customers: '/customers',
    suppliers: '/suppliers',
    rawMaterials: '/raw-materials',
    finishedGoods: '/finished-goods',
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, rmRes] = await Promise.all([
        api.get(endpointMap[tab], { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        tab === 'finishedGoods' ? api.get('/raw-materials', { params: { limit: 100 } }) : Promise.resolve(null),
      ]);
      setRows(extractItems(res));
      if (rmRes) setRawMaterials(extractItems(rmRes));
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

  const openCreate = () => {
    if (tab === 'customers') setForm({ customer_name: '', customer_type: 'WHOLESALER', phone: '', email: '', GSTIN: '', PAN: '', address: '' });
    if (tab === 'suppliers') setForm({ supplier_name: '', supplier_type: 'DISTRIBUTOR', phone: '', email: '', GSTIN: '', PAN: '', address: '' });
    if (tab === 'rawMaterials') setForm({ material_name: '', category: '', unit: 'KG', HSN: '', GST_rate: 12, reorder_level: 0 });
    if (tab === 'finishedGoods') setForm({ product_name: '', category: '', unit: 'PACK', size: '', HSN: '', GST_rate: 12 });
    setModalOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post(endpointMap[tab], form);
      toast('Record created successfully.');
      setModalOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleSaveBom = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/finished-goods/${bomModal.product_id}/bom`, {
        material_id: bomForm.material_id,
        quantity_per_unit: Number(bomForm.quantity_per_unit),
        unit: bomForm.unit,
        wastage_percent: Number(bomForm.wastage_percent || 0),
      });
      toast('BOM component saved.');
      setBomModal(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const columnsMap = {
    customers: [
      { key: 'customer_id', label: 'ID' },
      { key: 'customer_name', label: 'Customer Name' },
      { key: 'customer_type', label: 'Type' },
      { key: 'phone', label: 'Phone' },
      { key: 'GSTIN', label: 'GSTIN' },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    ],
    suppliers: [
      { key: 'supplier_id', label: 'ID' },
      { key: 'supplier_name', label: 'Supplier Name' },
      { key: 'supplier_type', label: 'Type' },
      { key: 'phone', label: 'Phone' },
      { key: 'GSTIN', label: 'GSTIN' },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    ],
    rawMaterials: [
      { key: 'material_id', label: 'ID' },
      { key: 'material_name', label: 'Material' },
      { key: 'category', label: 'Category' },
      { key: 'unit', label: 'Unit' },
      { key: 'GST_rate', label: 'GST %' },
      { key: 'reorder_level', label: 'Reorder' },
      { key: 'current_stock', label: 'Stock' },
    ],
    finishedGoods: [
      { key: 'product_id', label: 'ID' },
      { key: 'product_name', label: 'Product' },
      { key: 'category', label: 'Category' },
      { key: 'size', label: 'Size' },
      { key: 'unit', label: 'Unit' },
      { key: 'current_stock', label: 'Stock' },
      { key: 'bom', label: 'BOM Items', render: (r) => `${(r.BOM_embedded || []).length} items` },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          can('finished_goods:update') ? (
            <Button size="sm" variant="secondary" onClick={() => { setBomModal(r); setBomForm({ material_id: rawMaterials[0]?.material_id || '', quantity_per_unit: '', unit: rawMaterials[0]?.unit || 'KG', wastage_percent: 0 }); }}>
              Manage BOM
            </Button>
          ) : null,
      },
    ],
  };

  const canCreate =
    (tab === 'customers' && can('customers:create')) ||
    (tab === 'suppliers' && can('suppliers:create')) ||
    (tab === 'rawMaterials' && can('raw_materials:create')) ||
    (tab === 'finishedGoods' && can('finished_goods:create'));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Master Data"
        subtitle="Customers, suppliers, raw materials, and finished goods with embedded BOM."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {canCreate && <Button variant="primary" size="sm" onClick={openCreate}><Plus className="w-3.5 h-3.5" /> Add New</Button>}
          </div>
        }
      />

      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'customers', label: 'Customers' },
          { id: 'suppliers', label: 'Suppliers' },
          { id: 'rawMaterials', label: 'Raw Materials' },
          { id: 'finishedGoods', label: 'Finished Goods' },
        ]}
      />

      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={`Create ${tab}`}>
        <form onSubmit={handleCreate} className="space-y-3">
          {tab === 'customers' && (
            <>
              <Field label="Customer Name" required><input className={inputClass} required value={form.customer_name || ''} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} /></Field>
              <Field label="Type"><select className={selectClass} value={form.customer_type || 'WHOLESALER'} onChange={(e) => setForm({ ...form, customer_type: e.target.value })}><option>WHOLESALER</option><option>RETAILER</option><option>DISTRIBUTOR</option><option>CORPORATE</option><option>WALK_IN</option></select></Field>
              <Field label="Phone" required hint="10 digits only"><input type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="Enter a valid 10-digit phone number" placeholder="9876543210" className={inputClass} required value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: sanitizePhone(e.target.value) })} /></Field>
              <Field label="GSTIN"><input className={inputClass} value={form.GSTIN || ''} onChange={(e) => setForm({ ...form, GSTIN: e.target.value })} /></Field>
              <Field label="Address"><input className={inputClass} value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
            </>
          )}
          {tab === 'suppliers' && (
            <>
              <Field label="Supplier Name" required><input className={inputClass} required value={form.supplier_name || ''} onChange={(e) => setForm({ ...form, supplier_name: e.target.value })} /></Field>
              <Field label="Type"><select className={selectClass} value={form.supplier_type || 'DISTRIBUTOR'} onChange={(e) => setForm({ ...form, supplier_type: e.target.value })}><option>MANUFACTURER</option><option>DISTRIBUTOR</option><option>TRADER</option><option>MILL</option><option>OTHER</option></select></Field>
              <Field label="Phone" required hint="10 digits only"><input type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="Enter a valid 10-digit phone number" placeholder="9876543210" className={inputClass} required value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: sanitizePhone(e.target.value) })} /></Field>
              <Field label="GSTIN"><input className={inputClass} value={form.GSTIN || ''} onChange={(e) => setForm({ ...form, GSTIN: e.target.value })} /></Field>
              <Field label="Address"><input className={inputClass} value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
            </>
          )}
          {tab === 'rawMaterials' && (
            <>
              <Field label="Material Name" required><input className={inputClass} required value={form.material_name || ''} onChange={(e) => setForm({ ...form, material_name: e.target.value })} /></Field>
              <Field label="Category" required><input className={inputClass} required value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
              <Field label="Unit" required><input className={inputClass} required value={form.unit || ''} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></Field>
              <Field label="HSN"><input className={inputClass} value={form.HSN || ''} onChange={(e) => setForm({ ...form, HSN: e.target.value })} /></Field>
              <Field label="GST Rate %"><input type="number" step="0.01" className={inputClass} value={form.GST_rate ?? 12} onChange={(e) => setForm({ ...form, GST_rate: Number(e.target.value) })} /></Field>
              <Field label="Reorder Level"><input type="number" step="0.01" className={inputClass} value={form.reorder_level ?? 0} onChange={(e) => setForm({ ...form, reorder_level: Number(e.target.value) })} /></Field>
            </>
          )}
          {tab === 'finishedGoods' && (
            <>
              <Field label="Product Name" required><input className={inputClass} required value={form.product_name || ''} onChange={(e) => setForm({ ...form, product_name: e.target.value })} /></Field>
              <Field label="Category" required><input className={inputClass} required value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
              <Field label="Size"><input className={inputClass} value={form.size || ''} onChange={(e) => setForm({ ...form, size: e.target.value })} /></Field>
              <Field label="Unit" required><input className={inputClass} required value={form.unit || ''} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></Field>
              <Field label="HSN"><input className={inputClass} value={form.HSN || ''} onChange={(e) => setForm({ ...form, HSN: e.target.value })} /></Field>
              <Field label="GST Rate %"><input type="number" step="0.01" className={inputClass} value={form.GST_rate ?? 12} onChange={(e) => setForm({ ...form, GST_rate: Number(e.target.value) })} /></Field>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Save</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(bomModal)} onClose={() => setBomModal(null)} title={`Add/Update BOM — ${bomModal?.product_name || ''}`}>
        <form onSubmit={handleSaveBom} className="space-y-3">
          <Field label="Raw Material" required>
            <select className={selectClass} required value={bomForm.material_id} onChange={(e) => setBomForm({ ...bomForm, material_id: e.target.value })}>
              <option value="">Select material</option>
              {rawMaterials.map((m) => <option key={m.material_id} value={m.material_id}>{m.material_name} ({m.unit})</option>)}
            </select>
          </Field>
          <Field label="Qty Per Unit" required><input type="number" step="0.001" required className={inputClass} value={bomForm.quantity_per_unit} onChange={(e) => setBomForm({ ...bomForm, quantity_per_unit: e.target.value })} /></Field>
          <Field label="Wastage %"><input type="number" step="0.01" className={inputClass} value={bomForm.wastage_percent} onChange={(e) => setBomForm({ ...bomForm, wastage_percent: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setBomModal(null)}>Cancel</Button>
            <Button variant="primary" type="submit">Save Component</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
