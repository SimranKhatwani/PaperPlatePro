import React, { useState } from 'react';
import { Plus, Pencil, Trash2, Eye } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass } from '../ui/Primitives.jsx';
import { DataTable } from '../ui/DataTable.jsx';
import { formatINR, formatQty, getLinkedReason, INDIAN_STATES } from '../../utils/calculations.js';

export function MastersPage() {
  const { db, saveRecord, deleteRecord, askConfirm, toast } = useErp();
  const [tab, setTab] = useState('finishedProducts');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewItem, setViewItem] = useState(null);
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});

  const tabs = [
    { id: 'categories', label: 'Categories', count: db.categories.length },
    { id: 'rawMaterials', label: 'Raw Materials', count: db.rawMaterials.length },
    { id: 'finishedProducts', label: 'Finished Products', count: db.finishedProducts.length },
    { id: 'units', label: 'Units', count: db.units.length },
    { id: 'customers', label: 'Customers', count: db.customers.length },
    { id: 'suppliers', label: 'Suppliers', count: db.suppliers.length },
  ];

  const tabMeta = {
    categories: { label: 'Category', entity: 'category', title: 'Product Categories' },
    rawMaterials: { label: 'Raw Material', entity: 'rawMaterial', title: 'Raw & Packaging Materials' },
    finishedProducts: { label: 'Finished Product', entity: 'finishedProduct', title: 'Finished Products' },
    units: { label: 'Unit', entity: 'unit', title: 'Units of Measurement' },
    customers: { label: 'Customer', entity: 'customer', title: 'Customers' },
    suppliers: { label: 'Supplier', entity: 'supplier', title: 'Suppliers' },
  };

  const openNew = () => {
    setErrors({});
    if (tab === 'categories') setForm({ name: '', type: 'finished', hsn: '4823', description: '' });
    if (tab === 'rawMaterials') setForm({ sku: '', name: '', categoryId: db.categories.find((c) => c.type !== 'finished')?.id || '', stockType: 'raw', unit: 'Kg', hsn: '4811', gstRate: 12, avgRate: 0, stock: 0, minStock: 100 });
    if (tab === 'finishedProducts') setForm({ sku: '', name: '', categoryId: db.categories.find((c) => c.type === 'finished')?.id || '', size: '', gsm: 80, hsn: '4823', gstRate: 12, baseUnit: 'Pcs', packUnit: 'Pkt', pcsPerPacket: 100, sellingPrice: 0, looseStock: 0, packedStock: 0, minStock: 100, defaultBagId: db.rawMaterials.find((m) => m.stockType === 'packaging')?.id || '' });
    if (tab === 'units') setForm({ name: '', symbol: '', description: '' });
    if (tab === 'customers') setForm({ name: '', contactPerson: '', phone: '', email: '', gstin: '', state: 'Rajasthan', billingAddress: '', shippingAddress: '', creditLimit: 100000, openingBalance: 0 });
    if (tab === 'suppliers') setForm({ name: '', contactPerson: '', phone: '', email: '', gstin: '', state: 'Rajasthan', address: '', openingBalance: 0 });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setErrors({});
    setForm({ ...row });
    setModalOpen(true);
  };

  const handleDelete = async (row) => {
    const linkedReason = getLinkedReason(tabMeta[tab].entity, row.id, db);
    if (linkedReason) {
      toast(`Cannot delete "${row.name}" because it is ${linkedReason}.`, 'error');
      return;
    }
    const ok = await askConfirm({
      title: `Delete ${tabMeta[tab].label}?`,
      message: `Are you sure you want to permanently delete "${row.name}"? This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok) {
      deleteRecord(tab, row.id, 'Masters', tabMeta[tab].label);
    }
  };

  const validateAndSave = (e) => {
    e.preventDefault();
    const errs = {};
    if (!String(form.name || '').trim()) errs.name = 'Name is required.';
    if (tab === 'units' && !String(form.symbol || '').trim()) errs.symbol = 'Symbol is required.';
    if ((tab === 'rawMaterials' || tab === 'finishedProducts') && !String(form.sku || '').trim()) errs.sku = 'SKU is required.';
    if (tab === 'finishedProducts') {
      if (Number(form.pcsPerPacket) <= 0) errs.pcsPerPacket = 'Must be > 0.';
      if (Number(form.sellingPrice) < 0) errs.sellingPrice = 'Cannot be negative.';
    }
    if ((tab === 'customers' || tab === 'suppliers') && !String(form.phone || '').trim()) errs.phone = 'Phone number is required.';
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    const payload = { ...form };
    if (tab === 'rawMaterials') {
      payload.gstRate = Number(payload.gstRate || 0);
      payload.avgRate = Number(payload.avgRate || 0);
      payload.stock = Number(payload.stock || 0);
      payload.minStock = Number(payload.minStock || 0);
    }
    if (tab === 'finishedProducts') {
      payload.gsm = Number(payload.gsm || 0);
      payload.gstRate = Number(payload.gstRate || 0);
      payload.pcsPerPacket = Number(payload.pcsPerPacket || 100);
      payload.sellingPrice = Number(payload.sellingPrice || 0);
      payload.looseStock = Number(payload.looseStock || 0);
      payload.packedStock = Number(payload.packedStock || 0);
      payload.minStock = Number(payload.minStock || 0);
    }
    if (tab === 'customers') {
      payload.creditLimit = Number(payload.creditLimit || 0);
      payload.openingBalance = Number(payload.openingBalance || 0);
      if (!payload.shippingAddress) payload.shippingAddress = payload.billingAddress;
    }
    if (tab === 'suppliers') {
      payload.openingBalance = Number(payload.openingBalance || 0);
    }
    saveRecord(tab, payload, 'Masters', tabMeta[tab].label);
    setModalOpen(false);
  };

  const renderActions = (row) => (
    <div className="flex items-center justify-end gap-1">
      <button type="button" onClick={() => setViewItem(row)} className="p-1.5 rounded text-slate-500 hover:text-[#0F1E36] hover:bg-slate-100 cursor-pointer" title="View">
        <Eye className="w-3.5 h-3.5" />
      </button>
      <button type="button" onClick={() => openEdit(row)} className="p-1.5 rounded text-slate-500 hover:text-[#2F6F5E] hover:bg-slate-100 cursor-pointer" title="Edit">
        <Pencil className="w-3.5 h-3.5" />
      </button>
      <button type="button" onClick={() => handleDelete(row)} className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer" title="Delete">
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  const getCategoryName = (id) => db.categories.find((c) => c.id === id)?.name || '—';

  const columnsMap = {
    categories: [
      { key: 'name', label: 'Category Name', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.name}</span> },
      { key: 'type', label: 'Group', render: (r) => <span className="capitalize">{r.type}</span> },
      { key: 'hsn', label: 'Default HSN', cellClassName: 'font-mono' },
      { key: 'description', label: 'Description' },
      { key: 'actions', label: 'Actions', align: 'right', render: renderActions },
    ],
    rawMaterials: [
      { key: 'sku', label: 'SKU', cellClassName: 'font-mono text-[12.5px] font-medium' },
      { key: 'name', label: 'Material Name', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.name}</span> },
      { key: 'stockType', label: 'Bucket', render: (r) => <span className="capitalize">{r.stockType}</span> },
      { key: 'categoryId', label: 'Category', render: (r) => getCategoryName(r.categoryId) },
      { key: 'hsn', label: 'HSN', cellClassName: 'font-mono' },
      { key: 'gstRate', label: 'GST %', align: 'right', render: (r) => <span className="tabular-nums">{r.gstRate}%</span> },
      { key: 'avgRate', label: 'Avg Rate', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.avgRate)}/{r.unit}</span> },
      {
        key: 'stock',
        label: 'Stock',
        align: 'right',
        render: (r) => (
          <span className={`tabular-nums font-semibold ${r.stock <= r.minStock ? 'text-amber-700' : 'text-[#0F1E36]'}`}>
            {formatQty(r.stock, r.unit)}
          </span>
        ),
      },
      { key: 'actions', label: 'Actions', align: 'right', render: renderActions },
    ],
    finishedProducts: [
      { key: 'sku', label: 'SKU', cellClassName: 'font-mono text-[12.5px] font-medium' },
      { key: 'name', label: 'Product Name', render: (r) => (<div><p className="font-semibold text-[#0F1E36]">{r.name}</p><p className="text-[12.5px] text-slate-500">{r.size} &middot; {r.gsm} GSM</p></div>) },
      { key: 'hsn', label: 'HSN', cellClassName: 'font-mono' },
      { key: 'pcsPerPacket', label: 'Pack Conv.', align: 'right', render: (r) => <span className="tabular-nums">{r.pcsPerPacket} {r.baseUnit}/{r.packUnit}</span> },
      { key: 'sellingPrice', label: 'Selling Price', align: 'right', render: (r) => <span className="tabular-nums font-medium">{formatINR(r.sellingPrice)}/{r.packUnit}</span> },
      { key: 'gstRate', label: 'GST %', align: 'right', render: (r) => <span className="tabular-nums">{r.gstRate}%</span> },
      { key: 'packedStock', label: 'Packed Stock', align: 'right', render: (r) => <span className={`tabular-nums font-semibold ${r.packedStock <= r.minStock ? 'text-amber-700' : 'text-[#1E5E4B]'}`}>{formatQty(r.packedStock, r.packUnit)}</span> },
      { key: 'looseStock', label: 'Loose WIP', align: 'right', render: (r) => <span className="tabular-nums text-slate-600">{formatQty(r.looseStock, 'Pcs')}</span> },
      { key: 'actions', label: 'Actions', align: 'right', render: renderActions },
    ],
    units: [
      { key: 'symbol', label: 'Symbol', cellClassName: 'font-mono font-semibold text-[#0F1E36]' },
      { key: 'name', label: 'Unit Name', render: (r) => <span className="font-medium text-[#0F1E36]">{r.name}</span> },
      { key: 'description', label: 'Usage Description' },
      { key: 'actions', label: 'Actions', align: 'right', render: renderActions },
    ],
    customers: [
      { key: 'name', label: 'Customer Name', render: (r) => (<div><p className="font-semibold text-[#0F1E36]">{r.name}</p><p className="text-[12.5px] text-slate-500">{r.contactPerson || '—'} &middot; {r.phone}</p></div>) },
      { key: 'gstin', label: 'GSTIN', cellClassName: 'font-mono text-[12.5px]' },
      { key: 'state', label: 'State' },
      { key: 'creditLimit', label: 'Credit Limit', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.creditLimit, false)}</span> },
      { key: 'actions', label: 'Actions', align: 'right', render: renderActions },
    ],
    suppliers: [
      { key: 'name', label: 'Supplier Name', render: (r) => (<div><p className="font-semibold text-[#0F1E36]">{r.name}</p><p className="text-[12.5px] text-slate-500">{r.contactPerson || '—'} &middot; {r.phone}</p></div>) },
      { key: 'gstin', label: 'GSTIN', cellClassName: 'font-mono text-[12.5px]' },
      { key: 'state', label: 'State' },
      { key: 'email', label: 'Email' },
      { key: 'actions', label: 'Actions', align: 'right', render: renderActions },
    ],
  };

  const filtersMap = {
    categories: [{ key: 'type', label: 'Types', options: [{ value: 'finished', label: 'Finished' }, { value: 'raw', label: 'Raw' }, { value: 'packaging', label: 'Packaging' }] }],
    rawMaterials: [{ key: 'stockType', label: 'Buckets', options: [{ value: 'raw', label: 'Raw Material' }, { value: 'packaging', label: 'Packaging' }] }],
    finishedProducts: [{ key: 'categoryId', label: 'Categories', options: db.categories.filter((c) => c.type === 'finished').map((c) => ({ value: c.id, label: c.name })) }],
    customers: [{ key: 'state', label: 'States', options: INDIAN_STATES.map((s) => ({ value: s.name, label: s.name })) }],
    suppliers: [{ key: 'state', label: 'States', options: INDIAN_STATES.map((s) => ({ value: s.name, label: s.name })) }],
    units: [],
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Masters"
        subtitle="Manage product specifications, raw materials, packaging, units, customers, and suppliers."
        actions={
          <Button variant="primary" onClick={openNew}>
            <Plus className="w-4 h-4" />
            Add {tabMeta[tab].label}
          </Button>
        }
      />

      <SectionTabs tabs={tabs} active={tab} onChange={setTab} />

      <DataTable
        columns={columnsMap[tab]}
        data={db[tab] || []}
        searchKeys={['name', 'sku', 'gstin', 'phone', 'state', 'hsn', 'symbol', 'contactPerson']}
        searchPlaceholder={`Search ${tabMeta[tab].title.toLowerCase()}...`}
        filters={filtersMap[tab]}
      />

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`${form.id ? 'Edit' : 'Add'} ${tabMeta[tab].label}`}
        subtitle="All changes are saved immediately to LocalStorage."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="masters-form">Save {tabMeta[tab].label}</Button>
          </>
        }
      >
        <form id="masters-form" onSubmit={validateAndSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {tab === 'categories' && (
            <>
              <Field label="Category Name" required error={errors.name} className="sm:col-span-2">
                <input className={inputClass} value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Paper Plates" />
              </Field>
              <Field label="Category Group" required>
                <select className={selectClass} value={form.type || 'finished'} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  <option value="finished">Finished Goods</option>
                  <option value="raw">Raw Material</option>
                  <option value="packaging">Packaging Material</option>
                </select>
              </Field>
              <Field label="Default HSN Code">
                <input className={inputClass} value={form.hsn || ''} onChange={(e) => setForm({ ...form, hsn: e.target.value })} placeholder="4823" />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <textarea className={inputClass} rows={2} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </Field>
            </>
          )}

          {tab === 'rawMaterials' && (
            <>
              <Field label="SKU" required error={errors.sku}>
                <input className={inputClass} value={form.sku || ''} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="RM-SIL-80" />
              </Field>
              <Field label="Stock Bucket" required>
                <select className={selectClass} value={form.stockType || 'raw'} onChange={(e) => setForm({ ...form, stockType: e.target.value })}>
                  <option value="raw">Raw Material</option>
                  <option value="packaging">Packaging Material</option>
                </select>
              </Field>
              <Field label="Material Name" required error={errors.name} className="sm:col-span-2">
                <input className={inputClass} value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Silver PE Paper Roll (80 GSM)" />
              </Field>
              <Field label="Category">
                <select className={selectClass} value={form.categoryId || ''} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  {db.categories.filter((c) => c.type !== 'finished').map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Unit of Measurement">
                <select className={selectClass} value={form.unit || 'Kg'} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                  {db.units.map((u) => (
                    <option key={u.id} value={u.symbol}>{u.name} ({u.symbol})</option>
                  ))}
                </select>
              </Field>
              <Field label="HSN Code">
                <input className={inputClass} value={form.hsn || ''} onChange={(e) => setForm({ ...form, hsn: e.target.value })} />
              </Field>
              <Field label="GST Rate (%)">
                <select className={selectClass} value={form.gstRate ?? 12} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}>
                  {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                </select>
              </Field>
              <Field label="Average Rate (₹)">
                <input type="number" step="0.01" className={inputClass} value={form.avgRate ?? 0} onChange={(e) => setForm({ ...form, avgRate: e.target.value })} />
              </Field>
              <Field label="Min Stock Alert Level">
                <input type="number" step="0.01" className={inputClass} value={form.minStock ?? 0} onChange={(e) => setForm({ ...form, minStock: e.target.value })} />
              </Field>
              {!form.id && (
                <Field label="Opening Stock" className="sm:col-span-2">
                  <input type="number" step="0.01" className={inputClass} value={form.stock ?? 0} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
                </Field>
              )}
            </>
          )}

          {tab === 'finishedProducts' && (
            <>
              <Field label="SKU" required error={errors.sku}>
                <input className={inputClass} value={form.sku || ''} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="PP-SLV-06" />
              </Field>
              <Field label="Category">
                <select className={selectClass} value={form.categoryId || ''} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  {db.categories.filter((c) => c.type === 'finished').map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Product Name" required error={errors.name} className="sm:col-span-2">
                <input className={inputClass} value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="6-Inch Silver Paper Plate" />
              </Field>
              <Field label="Size">
                <input className={inputClass} value={form.size || ''} onChange={(e) => setForm({ ...form, size: e.target.value })} placeholder="6 Inch" />
              </Field>
              <Field label="GSM">
                <input type="number" className={inputClass} value={form.gsm ?? 80} onChange={(e) => setForm({ ...form, gsm: e.target.value })} />
              </Field>
              <Field label="HSN Code">
                <input className={inputClass} value={form.hsn || '4823'} onChange={(e) => setForm({ ...form, hsn: e.target.value })} />
              </Field>
              <Field label="GST Rate (%)">
                <select className={selectClass} value={form.gstRate ?? 12} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}>
                  {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                </select>
              </Field>
              <Field label="Pcs per Packet (Conversion)" required error={errors.pcsPerPacket} hint="Example: 100 paper plates = 1 packet">
                <input type="number" className={inputClass} value={form.pcsPerPacket ?? 100} onChange={(e) => setForm({ ...form, pcsPerPacket: e.target.value })} />
              </Field>
              <Field label="Selling Price (₹ per Packet)" required error={errors.sellingPrice}>
                <input type="number" step="0.01" className={inputClass} value={form.sellingPrice ?? 0} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} />
              </Field>
              <Field label="Min Stock Alert (Packets)">
                <input type="number" className={inputClass} value={form.minStock ?? 100} onChange={(e) => setForm({ ...form, minStock: e.target.value })} />
              </Field>
              <Field label="Default Poly Bag">
                <select className={selectClass} value={form.defaultBagId || ''} onChange={(e) => setForm({ ...form, defaultBagId: e.target.value })}>
                  <option value="">None</option>
                  {db.rawMaterials.filter((m) => m.stockType === 'packaging').map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </Field>
            </>
          )}

          {tab === 'units' && (
            <>
              <Field label="Unit Name" required error={errors.name}>
                <input className={inputClass} value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Packet" />
              </Field>
              <Field label="Symbol" required error={errors.symbol}>
                <input className={inputClass} value={form.symbol || ''} onChange={(e) => setForm({ ...form, symbol: e.target.value })} placeholder="Pkt" />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <textarea className={inputClass} rows={2} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </Field>
            </>
          )}

          {(tab === 'customers' || tab === 'suppliers') && (
            <>
              <Field label="Business / Party Name" required error={errors.name} className="sm:col-span-2">
                <input className={inputClass} value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="Contact Person">
                <input className={inputClass} value={form.contactPerson || ''} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
              </Field>
              <Field label="Phone" required error={errors.phone}>
                <input className={inputClass} value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </Field>
              <Field label="Email">
                <input type="email" className={inputClass} value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label="GSTIN" hint="Leave blank if unregistered">
                <input className={`${inputClass} font-mono uppercase`} value={form.gstin || ''} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="08AABCU9603R1ZM" />
              </Field>
              <Field label="State (Place of Supply)" required>
                <select className={selectClass} value={form.state || 'Rajasthan'} onChange={(e) => setForm({ ...form, state: e.target.value })}>
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.name}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </Field>
              <Field label={tab === 'customers' ? 'Credit Limit (₹)' : 'Opening Balance (₹)'}>
                <input
                  type="number"
                  className={inputClass}
                  value={tab === 'customers' ? (form.creditLimit ?? 0) : (form.openingBalance ?? 0)}
                  onChange={(e) =>
                    setForm(
                      tab === 'customers'
                        ? { ...form, creditLimit: e.target.value }
                        : { ...form, openingBalance: e.target.value }
                    )
                  }
                />
              </Field>
              {tab === 'customers' ? (
                <>
                  <Field label="Billing Address" className="sm:col-span-2">
                    <textarea className={inputClass} rows={2} value={form.billingAddress || ''} onChange={(e) => setForm({ ...form, billingAddress: e.target.value })} />
                  </Field>
                  <Field label="Shipping Address" className="sm:col-span-2">
                    <textarea className={inputClass} rows={2} value={form.shippingAddress || ''} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} />
                  </Field>
                </>
              ) : (
                <Field label="Address" className="sm:col-span-2">
                  <textarea className={inputClass} rows={2} value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                </Field>
              )}
            </>
          )}
        </form>
      </Modal>

      {/* View Detail Modal */}
      <Modal
        open={Boolean(viewItem)}
        onClose={() => setViewItem(null)}
        title={viewItem?.name || 'Details'}
        subtitle={tabMeta[tab].label}
        width="max-w-lg"
        footer={<Button variant="secondary" onClick={() => setViewItem(null)}>Close</Button>}
      >
        {viewItem && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13.5px]">
            {Object.entries(viewItem)
              .filter(([k]) => !['id', 'categoryId', 'defaultBagId'].includes(k))
              .map(([k, v]) => (
                <div key={k} className="border-b border-slate-100 pb-2">
                  <dt className="text-slate-500 capitalize">{k.replace(/([A-Z])/g, ' $1')}</dt>
                  <dd className="font-medium text-[#0F1E36] mt-0.5 break-words">{String(v === '' || v == null ? '—' : v)}</dd>
                </div>
              ))}
          </dl>
        )}
      </Modal>
    </div>
  );
}
