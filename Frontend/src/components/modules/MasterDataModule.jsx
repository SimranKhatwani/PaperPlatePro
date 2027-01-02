/**
 * @file Module 2: Master Data — Customers (with Code, Contact Person, City, State, Credit Limit,
 * Payment Terms, Status Filter, CSV Export, Edit & Delete), Suppliers, Raw Materials, and Finished Goods (+ BOM).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Plus, RefreshCw, Search, Download, Pencil, Trash2, Users, Truck, Layers, PackageCheck } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, CenteredLoader, Field, inputClass, Modal, PageHeader, sanitizePhone, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatINR } from '../../utils/calculations.js';
import { BomYieldCalculator } from '../ui/BomYieldCalculator.jsx';
import { effectiveConsumptionPerPiece, formatPackConversionLabel } from '../../utils/yieldCalculator.js';

const PAYMENT_TERMS = ['Advance', 'Net 15', 'Net 30', 'Net 45', 'Net 60', 'Due on Receipt'];

function CustomerStatusPill({ status }) {
  const s = String(status || '').toUpperCase();
  if (s === 'ACTIVE') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#EAF6F0] text-[#17523F] border border-[#C0E1D2] text-[12px] font-semibold whitespace-nowrap">
        Active Customer
      </span>
    );
  }
  if (s === 'LEAD') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[12px] font-semibold whitespace-nowrap">
        Lead
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[12px] font-semibold whitespace-nowrap">
      Inactive
    </span>
  );
}

function suggestNextCode(customers) {
  let maxNum = 0;
  for (const c of customers) {
    const match = String(c.customer_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `CUST-${String(Math.max(maxNum, customers.length) + 1).padStart(3, '0')}`;
}

function suggestNextSupCode(suppliers) {
  let maxNum = 0;
  for (const s of suppliers) {
    const match = String(s.supplier_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `SUP-${String(Math.max(maxNum, suppliers.length) + 1).padStart(3, '0')}`;
}

function SupplierStatusPill({ status }) {
  const active = String(status || '').toUpperCase() === 'ACTIVE';
  if (active) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#EAF6F0] text-[#17523F] border border-[#C0E1D2] text-[12px] font-semibold whitespace-nowrap">
        Active
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[12px] font-semibold whitespace-nowrap">
      Inactive
    </span>
  );
}

function suggestNextRmCode(materials) {
  let maxNum = 0;
  for (const m of materials) {
    const match = String(m.item_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `RM-${String(Math.max(maxNum, materials.length) + 1).padStart(3, '0')}`;
}

const DEFAULT_RM_CATEGORIES = [
  'Kraft Paper Reel',
  'PE Laminated Paper',
  'Silver Paper Roll',
  'Duplex Board',
  'Packaging Poly Bag',
  'Corrugated Box',
  'Printing Ink',
  'Raw Materials',
];

const DEFAULT_RM_UNITS = ['KG', 'ROLL', 'SHEET', 'PACK', 'BOX', 'PCS', 'LTR'];

function suggestNextFgCode(products) {
  let maxNum = 0;
  for (const p of products) {
    const match = String(p.item_code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `FG-${String(Math.max(maxNum, products.length) + 1).padStart(3, '0')}`;
}

const DEFAULT_FG_CATEGORIES = [
  'Paper Plate',
  'Dona / Bowl',
  'Thali / Partition Plate',
  'Silver Foil Plate',
  'Buffet Plate',
  'Kraft Paper Plate',
  'Finished Goods',
];

const DEFAULT_FG_UNITS = ['PACK', 'BOX', 'BUNDLE', 'PCS', 'DOZEN', 'KG'];

export function MasterDataModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('customers');
  const [rows, setRows] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Customers, Suppliers & Raw Materials search / status filter
  const [custSearch, setCustSearch] = useState('');
  const [custStatusFilter, setCustStatusFilter] = useState('ALL');
  const [supSearch, setSupSearch] = useState('');
  const [supStatusFilter, setSupStatusFilter] = useState('ALL');
  const [rmSearch, setRmSearch] = useState('');
  const [rmStatusFilter, setRmStatusFilter] = useState('ALL');
  const [fgSearch, setFgSearch] = useState('');
  const [fgStatusFilter, setFgStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [viewRecord, setViewRecord] = useState(null); // { type, data, index }
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [editingFinishedGood, setEditingFinishedGood] = useState(null);
  const [rmCategories, setRmCategories] = useState(DEFAULT_RM_CATEGORIES);
  const [fgCategories, setFgCategories] = useState(DEFAULT_FG_CATEGORIES);
  const [catMode, setCatMode] = useState('none'); // 'none' | 'add' | 'edit'
  const [catInput, setCatInput] = useState('');
  const [fgCatMode, setFgCatMode] = useState('none');
  const [fgCatInput, setFgCatInput] = useState('');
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
      const [res, rmRes, locRes] = await Promise.all([
        api.get(endpointMap[tab], { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        tab === 'finishedGoods' ? api.get('/raw-materials', { params: { branch_id: activeBranchId || undefined, limit: 100 } }) : Promise.resolve(null),
        tab === 'rawMaterials' ? api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined, limit: 100 } }).catch(() => null) : Promise.resolve(null),
      ]);
      const items = extractItems(res);
      setRows(items);
      if (tab === 'rawMaterials') {
        const dbCats = items.map((m) => String(m.category || '').trim()).filter(Boolean);
        setRmCategories((prev) => Array.from(new Set([...prev, ...dbCats])));
      }
      if (tab === 'finishedGoods') {
        const dbCats = items.map((p) => String(p.category || '').trim()).filter(Boolean);
        setFgCategories((prev) => Array.from(new Set([...prev, ...dbCats])));
      }
      if (rmRes) setRawMaterials(extractItems(rmRes));
      if (locRes) setLocations(extractItems(locRes));
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, activeBranchId]);

  useEffect(() => {
    load();
    const onDataChanged = () => load();
    window.addEventListener('paperflow:data-changed', onDataChanged);
    return () => window.removeEventListener('paperflow:data-changed', onDataChanged);
  }, [load]);

  const filteredCustomers = useMemo(() => {
    if (tab !== 'customers') return [];
    const q = custSearch.trim().toLowerCase();
    return rows.filter((c) => {
      if (custStatusFilter !== 'ALL' && String(c.status || '').toUpperCase() !== custStatusFilter) return false;
      if (!q) return true;
      return (
        String(c.customer_code || c.customer_id || '').toLowerCase().includes(q) ||
        String(c.customer_name || '').toLowerCase().includes(q) ||
        String(c.contact_person || '').toLowerCase().includes(q) ||
        String(c.GSTIN || '').toLowerCase().includes(q) ||
        String(c.city || '').toLowerCase().includes(q) ||
        String(c.state || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q)
      );
    });
  }, [tab, rows, custSearch, custStatusFilter]);

  const filteredSuppliers = useMemo(() => {
    if (tab !== 'suppliers') return [];
    const q = supSearch.trim().toLowerCase();
    return rows.filter((s) => {
      if (supStatusFilter !== 'ALL' && String(s.status || '').toUpperCase() !== supStatusFilter) return false;
      if (!q) return true;
      return (
        String(s.supplier_code || s.supplier_id || '').toLowerCase().includes(q) ||
        String(s.supplier_name || '').toLowerCase().includes(q) ||
        String(s.contact_person || '').toLowerCase().includes(q) ||
        String(s.GSTIN || '').toLowerCase().includes(q) ||
        String(s.city || '').toLowerCase().includes(q) ||
        String(s.state || '').toLowerCase().includes(q) ||
        String(s.phone || '').toLowerCase().includes(q)
      );
    });
  }, [tab, rows, supSearch, supStatusFilter]);

  const filteredRawMaterials = useMemo(() => {
    if (tab !== 'rawMaterials') return [];
    const q = rmSearch.trim().toLowerCase();
    return rows.filter((m) => {
      if (rmStatusFilter !== 'ALL' && String(m.status || 'ACTIVE').toUpperCase() !== rmStatusFilter) return false;
      if (!q) return true;
      return (
        String(m.item_code || m.material_id || '').toLowerCase().includes(q) ||
        String(m.material_name || '').toLowerCase().includes(q) ||
        String(m.description || '').toLowerCase().includes(q) ||
        String(m.category || '').toLowerCase().includes(q) ||
        String(m.default_location || '').toLowerCase().includes(q) ||
        String(m.HSN || '').toLowerCase().includes(q)
      );
    });
  }, [tab, rows, rmSearch, rmStatusFilter]);

  const filteredFinishedGoods = useMemo(() => {
    if (tab !== 'finishedGoods') return [];
    const q = fgSearch.trim().toLowerCase();
    return rows.filter((p) => {
      if (fgStatusFilter !== 'ALL' && String(p.status || 'ACTIVE').toUpperCase() !== fgStatusFilter) return false;
      if (!q) return true;
      return (
        String(p.item_code || p.product_id || '').toLowerCase().includes(q) ||
        String(p.product_name || '').toLowerCase().includes(q) ||
        String(p.description || '').toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q) ||
        String(p.size || '').toLowerCase().includes(q) ||
        String(p.HSN || '').toLowerCase().includes(q)
      );
    });
  }, [tab, rows, fgSearch, fgStatusFilter]);

  const openCreate = () => {
    setEditingCustomer(null);
    setEditingSupplier(null);
    setEditingMaterial(null);
    setEditingFinishedGood(null);
    if (tab === 'customers') {
      setForm({
        customer_code: suggestNextCode(rows),
        customer_name: '',
        contact_person: '',
        phone: '',
        email: '',
        GSTIN: '',
        PAN: '',
        city: '',
        state: '',
        address: '',
        credit_limit: '',
        payment_terms: '',
        customer_type: 'WHOLESALER',
        status: 'ACTIVE',
      });
    }
    if (tab === 'suppliers') {
      setForm({
        supplier_code: suggestNextSupCode(rows),
        supplier_name: '',
        contact_person: '',
        supplier_type: 'DISTRIBUTOR',
        phone: '',
        email: '',
        GSTIN: '',
        PAN: '',
        city: '',
        state: '',
        address: '',
        payment_terms: '',
        status: 'ACTIVE',
      });
    }
    if (tab === 'rawMaterials') {
      setCatMode('none');
      setCatInput('');
      setForm({
        item_code: suggestNextRmCode(rows),
        material_name: '',
        description: '',
        category: rmCategories[0] || DEFAULT_RM_CATEGORIES[0],
        unit: 'KG',
        default_location: '',
        HSN: '',
        GST_rate: 12,
        reorder_level: 0,
        price_per_unit: 0,
        status: 'ACTIVE',
      });
    }
    if (tab === 'finishedGoods') {
      setFgCatMode('none');
      setFgCatInput('');
      setForm({
        item_code: suggestNextFgCode(rows),
        product_name: '',
        description: '',
        category: fgCategories[0] || DEFAULT_FG_CATEGORIES[0],
        size: '',
        unit: 'PACK',
        base_unit: 'PCS',
        selling_unit: 'PACK',
        pieces_per_pack: 50,
        HSN: '',
        GST_rate: 12,
        price_per_unit: 0,
        status: 'ACTIVE',
      });
    }
    setModalOpen(true);
  };

  const openEditCustomer = (c, idx = 0) => {
    setEditingCustomer(c);
    setForm({
      customer_code: c.customer_code || `CUST-${String(idx + 1).padStart(3, '0')}`,
      customer_name: c.customer_name || '',
      contact_person: c.contact_person || '',
      phone: c.phone || '',
      email: c.email || '',
      GSTIN: c.GSTIN || '',
      PAN: c.PAN || '',
      city: c.city || '',
      state: c.state || '',
      address: c.address || '',
      credit_limit: c.credit_limit ?? 0,
      payment_terms: c.payment_terms || '',
      customer_type: c.customer_type || 'WHOLESALER',
      status: c.status || 'ACTIVE',
    });
    setModalOpen(true);
  };

  const openEditSupplier = (s, idx = 0) => {
    setEditingCustomer(null);
    setEditingSupplier(s);
    setForm({
      supplier_code: s.supplier_code || `SUP-${String(idx + 1).padStart(3, '0')}`,
      supplier_name: s.supplier_name || '',
      contact_person: s.contact_person || '',
      supplier_type: s.supplier_type || 'DISTRIBUTOR',
      phone: s.phone || '',
      email: s.email || '',
      GSTIN: s.GSTIN || '',
      PAN: s.PAN || '',
      city: s.city || '',
      state: s.state || '',
      address: s.address || '',
      payment_terms: s.payment_terms || '',
      status: s.status || 'ACTIVE',
    });
    setModalOpen(true);
  };

  const openEditMaterial = (m, idx = 0) => {
    setEditingCustomer(null);
    setEditingSupplier(null);
    setEditingMaterial(m);
    setCatMode('none');
    setCatInput('');
    if (m.category && !rmCategories.includes(m.category)) {
      setRmCategories((prev) => [...prev, m.category]);
    }
    setForm({
      item_code: m.item_code || `RM-${String(idx + 1).padStart(3, '0')}`,
      material_name: m.material_name || '',
      description: m.description || '',
      category: m.category || '',
      unit: m.unit || 'KG',
      default_location: m.default_location || '',
      HSN: m.HSN || '',
      GST_rate: m.GST_rate ?? 12,
      reorder_level: m.reorder_level ?? 0,
      price_per_unit: m.price_per_unit ?? 0,
      status: m.status || 'ACTIVE',
    });
    setModalOpen(true);
  };

  const handleDeleteMaterial = async (m) => {
    const ok = await askConfirm({
      title: 'Delete Raw Material?',
      message: `Permanently delete "${m.material_name}" (${m.item_code || m.material_id})?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/raw-materials/${m.material_id}`);
      toast('Raw material deleted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const exportMaterialsCsv = () => {
    const headers = ['Item Code', 'Material Name', 'Description', 'Category', 'UOM', 'Location', 'Reorder Level', 'Stock', 'Price/Unit', 'HSN', 'GST %', 'Status'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = [
      headers.join(','),
      ...filteredRawMaterials.map((m) =>
        [
          m.item_code || m.material_id,
          m.material_name,
          m.description || '',
          m.category,
          m.unit,
          m.default_location || '',
          m.reorder_level ?? 0,
          m.current_stock ?? 0,
          m.price_per_unit ?? 0,
          m.HSN || '',
          m.GST_rate ?? 0,
          m.status || 'ACTIVE',
        ].map(escape).join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'raw_materials.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const openEditFinishedGood = (p, idx = 0) => {
    setEditingCustomer(null);
    setEditingSupplier(null);
    setEditingMaterial(null);
    setEditingFinishedGood(p);
    setFgCatMode('none');
    setFgCatInput('');
    if (p.category && !fgCategories.includes(p.category)) {
      setFgCategories((prev) => [...prev, p.category]);
    }
    setForm({
      item_code: p.item_code || `FG-${String(idx + 1).padStart(3, '0')}`,
      product_name: p.product_name || '',
      description: p.description || '',
      category: p.category || '',
      size: p.size || '',
      unit: p.unit || 'PACK',
      base_unit: 'PCS',
      selling_unit: (p.selling_unit || p.unit || 'PCS').toUpperCase(),
      pieces_per_pack: (p.selling_unit || p.unit || 'PCS').toUpperCase() === 'PCS' ? 1 : (p.pieces_per_pack || 1),
      HSN: p.HSN || '',
      GST_rate: p.GST_rate ?? 12,
      price_per_unit: p.price_per_unit ?? 0,
      status: p.status || 'ACTIVE',
    });
    const firstMat = rawMaterials[0];
    setBomForm({
      material_id: firstMat?.material_id || '',
      quantity_per_unit: '',
      unit: (firstMat?.unit || 'KG').toUpperCase(),
      wastage_percent: 0,
    });
    setModalOpen(true);
  };

  const handleDeleteFinishedGood = async (p) => {
    const ok = await askConfirm({
      title: 'Delete Finished Good?',
      message: `Permanently delete "${p.product_name}" (${p.item_code || p.product_id})?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/finished-goods/${p.product_id}`);
      toast('Finished good deleted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const exportFinishedGoodsCsv = () => {
    const headers = ['Item Code', 'Product Name', 'Description', 'Category', 'Size', 'UOM', 'Stock', 'Price/Unit', 'HSN', 'GST %', 'BOM Items', 'Status'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = [
      headers.join(','),
      ...filteredFinishedGoods.map((p) =>
        [
          p.item_code || p.product_id,
          p.product_name,
          p.description || '',
          p.category,
          p.size || '',
          p.unit,
          p.current_stock ?? 0,
          p.price_per_unit ?? 0,
          p.HSN || '',
          p.GST_rate ?? 0,
          (p.BOM_embedded || []).length,
          p.status || 'ACTIVE',
        ].map(escape).join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'finished_goods.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (tab === 'customers') {
        const cleanPhone = sanitizePhone(form.phone);
        if (cleanPhone.length !== 10) {
          toast('Phone number must be exactly 10 digits.', 'error');
          return;
        }
        const payload = {
          customer_code: String(form.customer_code || '').trim().toUpperCase(),
          customer_name: String(form.customer_name || '').trim(),
          contact_person: String(form.contact_person || '').trim(),
          phone: cleanPhone,
          email: String(form.email || '').trim(),
          GSTIN: String(form.GSTIN || '').trim().toUpperCase(),
          PAN: String(form.PAN || '').trim().toUpperCase(),
          city: String(form.city || '').trim(),
          state: String(form.state || '').trim(),
          address: String(form.address || '').trim(),
          credit_limit: form.credit_limit === '' ? 0 : Number(form.credit_limit),
          payment_terms: String(form.payment_terms || '').trim(),
          customer_type: form.customer_type || 'WHOLESALER',
          status: form.status || 'ACTIVE',
        };
        if (editingCustomer) {
          await api.put(`/customers/${editingCustomer.customer_id}`, payload);
          toast('Customer updated successfully.');
        } else {
          await api.post('/customers', payload);
          toast('Customer created successfully.');
        }
      } else if (tab === 'suppliers') {
        const cleanPhone = sanitizePhone(form.phone);
        if (cleanPhone.length !== 10) {
          toast('Phone number must be exactly 10 digits.', 'error');
          return;
        }
        const payload = {
          supplier_code: String(form.supplier_code || '').trim().toUpperCase(),
          supplier_name: String(form.supplier_name || '').trim(),
          contact_person: String(form.contact_person || '').trim(),
          supplier_type: form.supplier_type || 'DISTRIBUTOR',
          phone: cleanPhone,
          email: String(form.email || '').trim(),
          GSTIN: String(form.GSTIN || '').trim().toUpperCase(),
          PAN: String(form.PAN || '').trim().toUpperCase(),
          city: String(form.city || '').trim(),
          state: String(form.state || '').trim(),
          address: String(form.address || '').trim(),
          payment_terms: String(form.payment_terms || '').trim(),
          status: form.status || 'ACTIVE',
        };
        if (editingSupplier) {
          await api.put(`/suppliers/${editingSupplier.supplier_id}`, payload);
          toast('Supplier updated successfully.');
        } else {
          await api.post('/suppliers', payload);
          toast('Supplier created successfully.');
        }
      } else if (tab === 'rawMaterials') {
        const payload = {
          item_code: String(form.item_code || '').trim().toUpperCase(),
          material_name: String(form.material_name || '').trim(),
          description: String(form.description || '').trim(),
          category: String(form.category || '').trim(),
          unit: String(form.unit || 'KG').trim().toUpperCase(),
          default_location: String(form.default_location || '').trim(),
          HSN: String(form.HSN || '').trim(),
          GST_rate: Number(form.GST_rate ?? 0),
          reorder_level: Number(form.reorder_level ?? 0),
          price_per_unit: Number(form.price_per_unit ?? 0),
          status: form.status || 'ACTIVE',
        };
        if (editingMaterial) {
          const targetId = editingMaterial.material_id || editingMaterial.id || editingMaterial._id;
          if (!targetId) {
            toast('Missing raw material ID. Please refresh and try again.', 'error');
            return;
          }
          await api.put(`/raw-materials/${targetId}`, payload);
          toast('Raw material updated successfully.');
        } else {
          await api.post('/raw-materials', payload);
          toast('Raw material created successfully.');
        }
      } else if (tab === 'finishedGoods') {
        const payload = {
          item_code: String(form.item_code || '').trim().toUpperCase(),
          product_name: String(form.product_name || '').trim(),
          description: String(form.description || '').trim(),
          category: String(form.category || '').trim(),
          size: String(form.size || '').trim(),
          unit: String(form.selling_unit || form.unit || 'PACK').trim().toUpperCase(),
          base_unit: 'PCS',
          selling_unit: String(form.selling_unit || 'PCS').trim().toUpperCase(),
          pieces_per_pack:
            String(form.selling_unit || 'PCS').trim().toUpperCase() === 'PCS'
              ? 1
              : Math.max(1, Math.floor(Number(form.pieces_per_pack || 1))),
          HSN: String(form.HSN || '').trim(),
          GST_rate: Number(form.GST_rate ?? 0),
          price_per_unit: Number(form.price_per_unit ?? 0),
          status: form.status || 'ACTIVE',
        };
        if (editingFinishedGood) {
          await api.put(`/finished-goods/${editingFinishedGood.product_id}`, payload);
          const pendingQty = Number(bomForm.quantity_per_unit);
          if (bomForm.material_id && Number.isFinite(pendingQty) && pendingQty > 0) {
            await api.post(`/finished-goods/${editingFinishedGood.product_id}/bom`, {
              material_id: bomForm.material_id,
              quantity_per_unit: pendingQty,
              unit: (bomForm.unit || 'KG').toUpperCase(),
              wastage_percent: Number(bomForm.wastage_percent || 0),
            });
          }
          toast('Finished good updated successfully.');
        } else {
          await api.post('/finished-goods', payload);
          toast('Finished good created successfully.');
        }
      } else {
        await api.post(endpointMap[tab], form);
        toast('Record created successfully.');
      }
      setModalOpen(false);
      setEditingCustomer(null);
      setEditingSupplier(null);
      setEditingMaterial(null);
      setEditingFinishedGood(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDeleteSupplier = async (s) => {
    const ok = await askConfirm({
      title: 'Delete Supplier?',
      message: `Permanently delete "${s.supplier_name}" (${s.supplier_code || s.supplier_id})?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/suppliers/${s.supplier_id}`);
      toast('Supplier deleted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const exportSuppliersCsv = () => {
    const headers = ['Code', 'Supplier Name', 'Contact Person', 'Phone', 'Email', 'GSTIN', 'City', 'State', 'Payment Terms', 'Status'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = [
      headers.join(','),
      ...filteredSuppliers.map((s) =>
        [
          s.supplier_code || s.supplier_id,
          s.supplier_name,
          s.contact_person || '',
          s.phone,
          s.email || '',
          s.GSTIN || '',
          s.city || '',
          s.state || '',
          s.payment_terms || '',
          s.status,
        ].map(escape).join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'suppliers.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteCustomer = async (c) => {
    const ok = await askConfirm({
      title: 'Delete Customer?',
      message: `Permanently delete "${c.customer_name}" (${c.customer_code || c.customer_id})?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/customers/${c.customer_id}`);
      toast('Customer deleted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const exportCustomersCsv = () => {
    const headers = ['Code', 'Company Name', 'Contact Person', 'Phone', 'Email', 'GSTIN', 'PAN', 'City', 'State', 'Credit Limit', 'Payment Terms', 'Status'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = [
      headers.join(','),
      ...filteredCustomers.map((c) =>
        [
          c.customer_code || c.customer_id,
          c.customer_name,
          c.contact_person || '',
          c.phone,
          c.email || '',
          c.GSTIN || '',
          c.PAN || '',
          c.city || '',
          c.state || '',
          c.credit_limit ?? 0,
          c.payment_terms || '',
          c.status,
        ].map(escape).join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'customers.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInlineSaveBom = async () => {
    if (!editingFinishedGood) return;
    if (!bomForm.material_id) {
      toast('Please select a raw material.', 'error');
      return;
    }
    const qty = Number(bomForm.quantity_per_unit);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast('Please enter a Qty Per Unit greater than 0.', 'error');
      return;
    }
    try {
      const res = await api.post(`/finished-goods/${editingFinishedGood.product_id}/bom`, {
        material_id: bomForm.material_id,
        quantity_per_unit: qty,
        unit: (bomForm.unit || 'KG').toUpperCase(),
        wastage_percent: Number(bomForm.wastage_percent || 0),
      });
      const updated = res?.data;
      if (updated?.BOM_embedded) {
        setEditingFinishedGood((prev) => (prev ? { ...prev, BOM_embedded: updated.BOM_embedded } : prev));
      } else {
        const refreshed = await api.get(`/finished-goods/${editingFinishedGood.product_id}`);
        if (refreshed?.data?.finished_good) setEditingFinishedGood(refreshed.data.finished_good);
      }
      setBomForm((prev) => ({ ...prev, quantity_per_unit: '', wastage_percent: 0 }));
      toast('BOM component saved.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleInlineRemoveBom = async (materialId) => {
    if (!editingFinishedGood) return;
    try {
      const res = await api.delete(`/finished-goods/${editingFinishedGood.product_id}/bom/${materialId}`);
      const updated = res?.data;
      if (updated?.BOM_embedded) {
        setEditingFinishedGood((prev) => (prev ? { ...prev, BOM_embedded: updated.BOM_embedded } : prev));
      } else {
        setEditingFinishedGood((prev) =>
          prev ? { ...prev, BOM_embedded: (prev.BOM_embedded || []).filter((b) => b.material_id !== materialId) } : prev
        );
      }
      toast('BOM component removed.', 'info');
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
    suppliers: [
      { key: 'supplier_id', label: 'ID' },
      { key: 'supplier_name', label: 'Supplier Name' },
      { key: 'supplier_type', label: 'Type' },
      { key: 'phone', label: 'Phone' },
      { key: 'GSTIN', label: 'GSTIN' },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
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
    <div className="space-y-5 animate-pf-in">
      <PageHeader
        title="Master Data"
        subtitle="Customers, suppliers, raw materials, and finished goods with embedded BOM."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            {canCreate && (
              <Button variant="accent" size="sm" onClick={openCreate}>
                <Plus className="w-4 h-4" /> {tab === 'customers' ? 'Add Customer' : tab === 'suppliers' ? 'Add Supplier' : tab === 'rawMaterials' ? 'Add Raw Material' : 'Add Finished Good'}
              </Button>
            )}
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

      {/* Redesigned Customers Section (Image 2 style) */}
      {tab === 'customers' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#DCE5E1] p-3.5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={custSearch}
                onChange={(e) => setCustSearch(e.target.value)}
                placeholder="Search Customers..."
                className={`${inputClass} pl-10 py-2`}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={custStatusFilter}
                onChange={(e) => setCustStatusFilter(e.target.value)}
                className={`${selectClass} w-40 py-2`}
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Customer</option>
                <option value="LEAD">Lead</option>
                <option value="INACTIVE">Inactive</option>
              </select>
              <Button variant="secondary" size="sm" onClick={exportCustomersCsv}>
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-[14px] text-red-700">{error}</div>
          )}

          <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
            <div className="overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500">
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Code</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Company Name</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Contact Person</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">GSTIN</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">City</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">State</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Credit Limit</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {filteredCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-5 py-12 text-center">
                        <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-[14.5px] font-semibold text-[#0F1E36]">
                          {loading ? <CenteredLoader label="Loading..." minHeight="min-h-[140px]" /> : 'No customers found'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredCustomers.map((c, idx) => (
                      <tr key={c.customer_id} className="hover:bg-[#F7FAF8] transition-colors">
                        <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-[#174236] whitespace-nowrap">
                          {c.customer_code || `CUST-${String(idx + 1).padStart(3, '0')}`}
                        </td>
                        <td className="px-4 py-3.5 text-[14px] font-bold text-[#0F1E36] whitespace-nowrap">
                          {c.customer_name}
                        </td>
                        <td className="px-4 py-3.5 text-[13.5px] text-slate-600 whitespace-nowrap">
                          {c.contact_person || '—'}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[13px] text-slate-600 whitespace-nowrap">
                          {c.GSTIN || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-[13.5px] text-slate-600 whitespace-nowrap">
                          {c.city || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-[13.5px] text-slate-600 whitespace-nowrap">
                          {c.state || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-[13.5px] font-bold text-[#0F1E36] text-right tabular-nums whitespace-nowrap">
                          {formatINR(c.credit_limit || 0)}
                        </td>
                        <td className="px-4 py-3.5">
                          <CustomerStatusPill status={c.status} />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setViewRecord({ type: 'customers', data: c, index: idx })}
                              title="View customer"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] transition-colors cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {can('customers:update') && (
                              <button
                                type="button"
                                onClick={() => openEditCustomer(c, idx)}
                                title="Edit customer"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {can('customers:delete') && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCustomer(c)}
                                title="Delete customer"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-[#E6ECE9] bg-[#F8FBFA] text-[13px] text-slate-500 font-medium">
              Showing <strong className="text-[#0F1E36]">{filteredCustomers.length}</strong> record{filteredCustomers.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>
      ) : tab === 'suppliers' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#DCE5E1] p-3.5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={supSearch}
                onChange={(e) => setSupSearch(e.target.value)}
                placeholder="Search Suppliers..."
                className={`${inputClass} pl-10 py-2`}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={supStatusFilter}
                onChange={(e) => setSupStatusFilter(e.target.value)}
                className={`${selectClass} w-40 py-2`}
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
              <Button variant="secondary" size="sm" onClick={exportSuppliersCsv}>
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-[14px] text-red-700">{error}</div>
          )}

          <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
            <div className="overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500">
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Code</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Supplier Name</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Contact Person</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">GSTIN</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">City</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">State</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Payment Terms</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {filteredSuppliers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-5 py-12 text-center">
                        <Truck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-[14.5px] font-semibold text-[#0F1E36]">
                          {loading ? <CenteredLoader label="Loading..." minHeight="min-h-[140px]" /> : 'No suppliers found'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredSuppliers.map((s, idx) => {
                      const inactive = String(s.status || '').toUpperCase() === 'INACTIVE';
                      return (
                        <tr key={s.supplier_id} className={`hover:bg-[#F7FAF8] transition-colors ${inactive ? 'opacity-65' : ''}`}>
                          <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-[#174236] whitespace-nowrap">
                            {s.supplier_code || `SUP-${String(idx + 1).padStart(3, '0')}`}
                          </td>
                          <td className="px-4 py-3.5 text-[14px] font-bold text-[#0F1E36] whitespace-nowrap">
                            {s.supplier_name}
                          </td>
                          <td className="px-4 py-3.5 text-[13.5px] text-slate-600 whitespace-nowrap">
                            {s.contact_person || '—'}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[13px] text-slate-600 whitespace-nowrap">
                            {s.GSTIN || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-[13.5px] text-slate-600 whitespace-nowrap">
                            {s.city || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-[13.5px] text-slate-600 whitespace-nowrap">
                            {s.state || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-[13.5px] text-slate-600 whitespace-nowrap">
                            {s.payment_terms || '—'}
                          </td>
                          <td className="px-4 py-3.5">
                            <SupplierStatusPill status={s.status} />
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setViewRecord({ type: 'suppliers', data: s, index: idx })}
                                title="View supplier"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {can('suppliers:update') && (
                                <button
                                  type="button"
                                  onClick={() => openEditSupplier(s, idx)}
                                  title="Edit supplier"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {can('suppliers:delete') && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSupplier(s)}
                                  title="Delete supplier"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-[#E6ECE9] bg-[#F8FBFA] text-[13px] text-slate-500 font-medium">
              Showing <strong className="text-[#0F1E36]">{filteredSuppliers.length}</strong> record{filteredSuppliers.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>
      ) : tab === 'rawMaterials' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#DCE5E1] p-3.5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={rmSearch}
                onChange={(e) => setRmSearch(e.target.value)}
                placeholder="Search Raw Materials..."
                className={`${inputClass} pl-10 py-2`}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={rmStatusFilter}
                onChange={(e) => setRmStatusFilter(e.target.value)}
                className={`${selectClass} w-40 py-2`}
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
              <Button variant="secondary" size="sm" onClick={exportMaterialsCsv}>
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-[14px] text-red-700">{error}</div>
          )}

          <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
            <div className="overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500">
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Item Code</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Material Name</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Description</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Category</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">UOM</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Location</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Reorder</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Stock</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Price / Unit</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {filteredRawMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-5 py-12 text-center">
                        <Layers className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-[14.5px] font-semibold text-[#0F1E36]">
                          {loading ? <CenteredLoader label="Loading..." minHeight="min-h-[140px]" /> : 'No raw materials found'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredRawMaterials.map((m, idx) => {
                      const inactive = String(m.status || 'ACTIVE').toUpperCase() === 'INACTIVE';
                      return (
                        <tr key={m.material_id} className={`hover:bg-[#F7FAF8] transition-colors ${inactive ? 'opacity-65' : ''}`}>
                          <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-[#174236] whitespace-nowrap">
                            {m.item_code || `RM-${String(idx + 1).padStart(3, '0')}`}
                          </td>
                          <td className="px-4 py-3.5 text-[14px] font-bold text-[#0F1E36] whitespace-nowrap">
                            {m.material_name}
                          </td>
                          <td className="px-4 py-3.5 text-[13px] text-slate-600 max-w-[180px] truncate">
                            {m.description || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-[13.5px] text-slate-700 whitespace-nowrap">
                            {m.category}
                          </td>
                          <td className="px-4 py-3.5 text-[13px] font-semibold text-slate-600 whitespace-nowrap">
                            {m.unit}
                          </td>
                          <td className="px-4 py-3.5 text-[13px] text-slate-600 whitespace-nowrap">
                            {m.default_location || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-[13.5px] text-slate-700 text-right tabular-nums whitespace-nowrap">
                            {m.reorder_level ?? 0} <span className="text-[11.5px] font-semibold text-[#174236]">{m.unit || ''}</span>
                          </td>
                          <td className="px-4 py-3.5 text-[13.5px] font-bold text-[#0F1E36] text-right tabular-nums whitespace-nowrap">
                            {m.current_stock ?? 0}
                          </td>
                          <td className="px-4 py-3.5 text-[13.5px] font-bold text-[#17523F] text-right tabular-nums whitespace-nowrap">
                            {formatINR(m.price_per_unit || 0)}
                          </td>
                          <td className="px-4 py-3.5">
                            <SupplierStatusPill status={m.status || 'ACTIVE'} />
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setViewRecord({ type: 'rawMaterials', data: m, index: idx })}
                                title="View raw material"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {can('raw_materials:update') && (
                                <button
                                  type="button"
                                  onClick={() => openEditMaterial(m, idx)}
                                  title="Edit raw material"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {can('raw_materials:delete') && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMaterial(m)}
                                  title="Delete raw material"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-[#E6ECE9] bg-[#F8FBFA] text-[13px] text-slate-500 font-medium">
              Showing <strong className="text-[#0F1E36]">{filteredRawMaterials.length}</strong> record{filteredRawMaterials.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#DCE5E1] p-3.5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={fgSearch}
                onChange={(e) => setFgSearch(e.target.value)}
                placeholder="Search Finished Goods..."
                className={`${inputClass} pl-10 py-2`}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={fgStatusFilter}
                onChange={(e) => setFgStatusFilter(e.target.value)}
                className={`${selectClass} w-40 py-2`}
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
              <Button variant="secondary" size="sm" onClick={exportFinishedGoodsCsv}>
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-[14px] text-red-700">{error}</div>
          )}

          <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
            <div className="overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500">
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider">Code</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider">Product Name</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider">Description</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider">Category</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider">Size</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider">UOM</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider text-right">Stock</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider text-right">Price</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider">BOM</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider">Status</th>
                    <th className="px-2.5 py-3 text-[11px] font-bold uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {filteredFinishedGoods.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-5 py-12 text-center">
                        <PackageCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-[14.5px] font-semibold text-[#0F1E36]">
                          {loading ? <CenteredLoader label="Loading..." minHeight="min-h-[140px]" /> : 'No finished goods found'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredFinishedGoods.map((p, idx) => {
                      const inactive = String(p.status || 'ACTIVE').toUpperCase() === 'INACTIVE';
                      return (
                        <tr key={p.product_id} className={`hover:bg-[#F7FAF8] transition-colors ${inactive ? 'opacity-65' : ''}`}>
                          <td className="px-2.5 py-3 font-mono text-[12.5px] font-bold text-[#174236] whitespace-nowrap">
                            {p.item_code || `FG-${String(idx + 1).padStart(3, '0')}`}
                          </td>
                          <td className="px-2.5 py-3 text-[13.5px] font-bold text-[#0F1E36] max-w-[160px] leading-snug">
                            {p.product_name}
                          </td>
                          <td className="px-2.5 py-3 text-[12.5px] text-slate-600 max-w-[100px] truncate">
                            {p.description || '—'}
                          </td>
                          <td className="px-2.5 py-3 text-[13px] text-slate-700 whitespace-nowrap">
                            {p.category}
                          </td>
                          <td className="px-2.5 py-3 text-[12.5px] text-slate-600 whitespace-nowrap">
                            {p.size || '—'}
                          </td>
                          <td className="px-2.5 py-3 text-[12.5px] font-semibold text-slate-600 whitespace-nowrap">
                            {p.unit}
                          </td>
                          <td className="px-2.5 py-3 text-[13px] font-bold text-[#0F1E36] text-right tabular-nums whitespace-nowrap">
                            {p.current_stock ?? 0}
                          </td>
                          <td className="px-2.5 py-3 text-[13px] font-bold text-[#17523F] text-right tabular-nums whitespace-nowrap">
                            {formatINR(p.price_per_unit || 0)}
                          </td>
                          <td className="px-2.5 py-3 text-[12px] text-slate-700 max-w-[180px]">
                            {(p.BOM_embedded || []).length === 0 ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <div className="space-y-0.5">
                                {(p.BOM_embedded || []).map((b, bIdx) => {
                                  const mat = rawMaterials.find((m) => m.material_id === b.material_id);
                                  const matName = b.material_name || mat?.material_name || b.material_id;
                                  const wastage = Number(b.wastage_percent ?? 0);
                                  return (
                                    <div key={bIdx} className="leading-snug">
                                      <span className="font-semibold text-[#0F1E36]">{matName}</span>
                                      <span className="text-[#17523F] font-semibold tabular-nums ml-1">
                                        {b.quantity_per_unit} {b.unit || ''}
                                      </span>
                                      {wastage > 0 && (
                                        <span className="text-slate-400 text-[11px] ml-1">({wastage}%)</span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-3">
                            <SupplierStatusPill status={p.status || 'ACTIVE'} />
                          </td>
                          <td className="px-2.5 py-3">
                            <div className="flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                onClick={() => setViewRecord({ type: 'finishedGoods', data: p, index: idx })}
                                title="View finished good"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {can('finished_goods:update') && (
                                <button
                                  type="button"
                                  onClick={() => openEditFinishedGood(p, idx)}
                                  title="Edit finished good"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {can('finished_goods:delete') && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFinishedGood(p)}
                                  title="Delete finished good"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-[#E6ECE9] bg-[#F8FBFA] text-[13px] text-slate-500 font-medium">
              Showing <strong className="text-[#0F1E36]">{filteredFinishedGoods.length}</strong> record{filteredFinishedGoods.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Record Modal */}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditingCustomer(null); setEditingSupplier(null); setEditingMaterial(null); setEditingFinishedGood(null); }}
        title={
          tab === 'customers'
            ? (editingCustomer ? `Edit Customer — ${editingCustomer.customer_name}` : 'Add New Customers Record')
            : tab === 'suppliers'
              ? (editingSupplier ? `Edit Supplier — ${editingSupplier.supplier_name}` : 'Add New Suppliers Record')
              : tab === 'rawMaterials'
                ? (editingMaterial ? `Edit Raw Material — ${editingMaterial.material_name || editingMaterial.item_code || 'Raw Material'}` : 'Add New Raw Materials Record')
                : (editingFinishedGood ? `Edit Finished Good — ${editingFinishedGood.product_name}` : 'Add New Finished Goods Record')
        }
        subtitle="PaperFlow ERP Master Data Entry"
        width="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {tab === 'customers' && (
            <>
              <Field label="Customer Code (Auto-Suggested)">
                <input
                  className={`${inputClass} font-mono font-bold`}
                  placeholder="CUST-001"
                  value={form.customer_code || ''}
                  onChange={(e) => setForm({ ...form, customer_code: e.target.value.toUpperCase() })}
                />
              </Field>

              <Field label="Company Name / Title" required>
                <input
                  className={inputClass}
                  required
                  placeholder="e.g. Metro Paper Traders Pvt Ltd"
                  value={form.customer_name || ''}
                  onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Contact Person">
                  <input
                    className={inputClass}
                    placeholder="e.g. Rajesh Shah"
                    value={form.contact_person || ''}
                    onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                  />
                </Field>
                <Field label="Phone Number" required hint="10 digits only">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    title="Enter a valid 10-digit phone number"
                    placeholder="9876543210"
                    className={inputClass}
                    required
                    value={form.phone || ''}
                    onChange={(e) => setForm({ ...form, phone: sanitizePhone(e.target.value) })}
                  />
                </Field>

                <Field label="Email Address">
                  <input
                    type="email"
                    className={inputClass}
                    placeholder="contact@company.com"
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </Field>
                <Field label="GSTIN Number">
                  <input
                    className={`${inputClass} font-mono`}
                    maxLength={15}
                    placeholder="E.G. 24AAACA1234A1Z5"
                    value={form.GSTIN || ''}
                    onChange={(e) => setForm({ ...form, GSTIN: e.target.value.toUpperCase() })}
                  />
                </Field>

                <Field label="City">
                  <input
                    className={inputClass}
                    placeholder="e.g. Surat"
                    value={form.city || ''}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                  />
                </Field>
                <Field label="State">
                  <input
                    className={inputClass}
                    placeholder="e.g. Gujarat"
                    value={form.state || ''}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                  />
                </Field>
              </div>

              <Field label="Address">
                <textarea
                  rows={2}
                  className={inputClass}
                  placeholder="Plot 45, GIDC Industrial Estate..."
                  value={form.address || ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Credit Limit (₹)">
                  <input
                    type="number"
                    min={0}
                    className={inputClass}
                    placeholder="e.g. 500000"
                    value={form.credit_limit ?? ''}
                    onChange={(e) => setForm({ ...form, credit_limit: e.target.value })}
                  />
                </Field>
                <Field label="Customer Status">
                  <select
                    className={selectClass}
                    value={form.status || 'ACTIVE'}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                  >
                    <option value="ACTIVE">Active Customer</option>
                    <option value="LEAD">Lead</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </Field>

                <Field label="PAN Number">
                  <input
                    className={`${inputClass} font-mono`}
                    maxLength={10}
                    placeholder="E.G. ABCDE1234F"
                    value={form.PAN || ''}
                    onChange={(e) => setForm({ ...form, PAN: e.target.value.toUpperCase() })}
                  />
                </Field>
                <Field label="Payment Terms">
                  <select
                    className={selectClass}
                    value={form.payment_terms || ''}
                    onChange={(e) => setForm({ ...form, payment_terms: e.target.value })}
                  >
                    <option value="">-- Select Terms --</option>
                    {PAYMENT_TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Field>
              </div>

              <Field label="Customer Type">
                <select
                  className={selectClass}
                  value={form.customer_type || 'WHOLESALER'}
                  onChange={(e) => setForm({ ...form, customer_type: e.target.value })}
                >
                  <option value="WHOLESALER">Wholesaler</option>
                  <option value="RETAILER">Retailer</option>
                  <option value="DISTRIBUTOR">Distributor</option>
                  <option value="CORPORATE">Corporate</option>
                  <option value="WALK_IN">Walk In</option>
                </select>
              </Field>
            </>
          )}
          {tab === 'suppliers' && (
            <>
              <Field label="Supplier Code (Auto-Suggested)">
                <input
                  className={`${inputClass} font-mono font-bold`}
                  placeholder="SUP-001"
                  value={form.supplier_code || ''}
                  onChange={(e) => setForm({ ...form, supplier_code: e.target.value.toUpperCase() })}
                />
              </Field>

              <Field label="Supplier / Vendor Name" required>
                <input
                  className={inputClass}
                  required
                  placeholder="e.g. Bharat Kraft Paper Mills Ltd"
                  value={form.supplier_name || ''}
                  onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Contact Person">
                  <input
                    className={inputClass}
                    placeholder="e.g. Amit Patel"
                    value={form.contact_person || ''}
                    onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                  />
                </Field>
                <Field label="Phone Number" required hint="10 digits only">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    title="Enter a valid 10-digit phone number"
                    placeholder="9876543210"
                    className={inputClass}
                    required
                    value={form.phone || ''}
                    onChange={(e) => setForm({ ...form, phone: sanitizePhone(e.target.value) })}
                  />
                </Field>

                <Field label="Email Address">
                  <input
                    type="email"
                    className={inputClass}
                    placeholder="orders@supplier.com"
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </Field>
                <Field label="GSTIN Number">
                  <input
                    className={`${inputClass} font-mono`}
                    maxLength={15}
                    placeholder="E.G. 24BBBCB5678B1Z9"
                    value={form.GSTIN || ''}
                    onChange={(e) => setForm({ ...form, GSTIN: e.target.value.toUpperCase() })}
                  />
                </Field>

                <Field label="City">
                  <input
                    className={inputClass}
                    placeholder="e.g. Vapi"
                    value={form.city || ''}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                  />
                </Field>
                <Field label="State">
                  <input
                    className={inputClass}
                    placeholder="e.g. Gujarat"
                    value={form.state || ''}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                  />
                </Field>
              </div>

              <Field label="Address">
                <textarea
                  rows={2}
                  className={inputClass}
                  placeholder="Phase 3, GIDC Industrial Colony..."
                  value={form.address || ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Payment Terms">
                  <input
                    className={inputClass}
                    placeholder="e.g. Net 30 Days"
                    value={form.payment_terms || ''}
                    onChange={(e) => setForm({ ...form, payment_terms: e.target.value })}
                  />
                </Field>
                <Field label="Supplier Type">
                  <select
                    className={selectClass}
                    value={form.supplier_type || 'DISTRIBUTOR'}
                    onChange={(e) => setForm({ ...form, supplier_type: e.target.value })}
                  >
                    <option value="MANUFACTURER">Manufacturer</option>
                    <option value="DISTRIBUTOR">Distributor</option>
                    <option value="TRADER">Trader</option>
                    <option value="MILL">Mill</option>
                    <option value="OTHER">Other</option>
                  </select>
                </Field>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E6ECE9]">
                <div>
                  <p className="text-[13px] font-bold uppercase tracking-wide text-[#0F1E36]">Record Activation Status</p>
                  <p className="text-[12.5px] text-slate-500">
                    {form.status === 'INACTIVE' ? 'Inactive (Record is disabled)' : 'Active (Record is enabled)'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.status !== 'INACTIVE'}
                  onClick={() => setForm({ ...form, status: form.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE' })}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    form.status !== 'INACTIVE' ? 'bg-[#1E5345]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      form.status !== 'INACTIVE' ? 'translate-x-[22px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>
            </>
          )}
          {tab === 'rawMaterials' && (
            <>
              <Field label="Item Code (Auto-Suggested)">
                <input
                  className={`${inputClass} font-mono font-bold`}
                  placeholder="RM-001"
                  value={form.item_code || ''}
                  onChange={(e) => setForm({ ...form, item_code: e.target.value.toUpperCase() })}
                />
              </Field>

              <Field label="Raw Material Name / Base Label" required>
                <input
                  className={inputClass}
                  required
                  placeholder="e.g. 180 GSM Kraft Paper Roll, PE Coated Sheet"
                  value={form.material_name || ''}
                  onChange={(e) => setForm({ ...form, material_name: e.target.value })}
                />
              </Field>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[13.5px] font-semibold text-slate-700">
                    Category <span className="text-red-600">*</span>
                  </label>
                  <div className="flex items-center gap-2.5 text-[12.5px] font-semibold">
                    <button
                      type="button"
                      onClick={() => { setCatMode('add'); setCatInput(''); }}
                      className="inline-flex items-center gap-1 text-[#1E5345] hover:text-[#174236] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add New
                    </button>
                    <button
                      type="button"
                      disabled={!form.category}
                      onClick={() => { setCatMode('edit'); setCatInput(form.category || ''); }}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0F1E36] cursor-pointer disabled:opacity-40"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={!form.category}
                      onClick={() => {
                        const target = form.category;
                        if (!target) return;
                        const remaining = rmCategories.filter((c) => c !== target);
                        setRmCategories(remaining);
                        setForm({ ...form, category: remaining[0] || '' });
                        setCatMode('none');
                        toast(`Removed category "${target}".`, 'info');
                      }}
                      className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>

                <select
                  className={selectClass}
                  required
                  value={form.category || ''}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {rmCategories.length === 0 ? (
                    <option value="">No categories — click + Add New</option>
                  ) : (
                    rmCategories.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))
                  )}
                </select>

                {catMode !== 'none' && (
                  <div className="mt-2 flex items-center gap-2 bg-[#F2F8F5] border border-[#CBE2D7] rounded-lg p-2">
                    <input
                      type="text"
                      autoFocus
                      placeholder={catMode === 'add' ? 'New category name...' : 'Rename category...'}
                      value={catInput}
                      onChange={(e) => setCatInput(e.target.value)}
                      className={`${inputClass} py-1.5 text-[13.5px] flex-1`}
                    />
                    <Button
                      type="button"
                      variant="accent"
                      size="sm"
                      onClick={() => {
                        const clean = catInput.trim();
                        if (!clean) return;
                        if (catMode === 'add') {
                          setRmCategories((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
                          setForm({ ...form, category: clean });
                        } else {
                          const old = form.category;
                          setRmCategories((prev) =>
                            Array.from(new Set(prev.map((c) => (c === old ? clean : c))))
                          );
                          setForm({ ...form, category: clean });
                        }
                        setCatMode('none');
                        setCatInput('');
                      }}
                    >
                      Save
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => { setCatMode('none'); setCatInput(''); }}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Unit of Measure (UOM)" required>
                  <select
                    className={selectClass}
                    required
                    value={form.unit || 'KG'}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  >
                    {DEFAULT_RM_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </Field>
                <Field label="Default Storage Location">
                  <input
                    list="pf-rm-locations"
                    className={inputClass}
                    placeholder="-- Select or type location --"
                    value={form.default_location || ''}
                    onChange={(e) => setForm({ ...form, default_location: e.target.value })}
                  />
                  <datalist id="pf-rm-locations">
                    {locations.map((loc) => <option key={loc.location_id} value={loc.location_name} />)}
                  </datalist>
                </Field>
              </div>

              <Field label="Material Description">
                <input
                  className={inputClass}
                  placeholder="GSM, thickness, grade, coating specs..."
                  value={form.description || ''}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </Field>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <Field label="Price / Unit (₹)">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className={inputClass}
                    value={form.price_per_unit ?? 0}
                    onChange={(e) => setForm({ ...form, price_per_unit: e.target.value })}
                  />
                </Field>
                <Field label="Reorder Level & Unit">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      className="flex-1 min-w-0 px-3 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                      value={form.reorder_level ?? 0}
                      onChange={(e) => setForm({ ...form, reorder_level: e.target.value })}
                    />
                    <input
                      list="pf-rm-reorder-units"
                      placeholder="KG"
                      title="Edit unit"
                      className="w-[74px] shrink-0 px-2 py-2.5 text-center rounded-lg bg-[#EAF4EF] border border-[#CFE2DA] text-[12px] font-bold text-[#174236] uppercase focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                      value={form.unit || ''}
                      onChange={(e) => setForm({ ...form, unit: e.target.value.toUpperCase() })}
                    />
                    <datalist id="pf-rm-reorder-units">
                      <option value="KG" />
                      <option value="GRAM" />
                      <option value="ROLL" />
                      <option value="SHEET" />
                      <option value="PCS" />
                      <option value="PACK" />
                      <option value="BOX" />
                      <option value="MTR" />
                      <option value="LTR" />
                    </datalist>
                  </div>
                </Field>
                <Field label="HSN Code">
                  <input
                    className={`${inputClass} font-mono`}
                    placeholder="4804"
                    value={form.HSN || ''}
                    onChange={(e) => setForm({ ...form, HSN: e.target.value })}
                  />
                </Field>
                <Field label="GST Rate %">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    className={inputClass}
                    value={form.GST_rate ?? 12}
                    onChange={(e) => setForm({ ...form, GST_rate: e.target.value })}
                  />
                </Field>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E6ECE9]">
                <div>
                  <p className="text-[13px] font-bold uppercase tracking-wide text-[#0F1E36]">Record Activation Status</p>
                  <p className="text-[12.5px] text-slate-500">
                    {form.status === 'INACTIVE' ? 'Inactive (Record is disabled)' : 'Active (Record is enabled)'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.status !== 'INACTIVE'}
                  onClick={() => setForm({ ...form, status: form.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE' })}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    form.status !== 'INACTIVE' ? 'bg-[#1E5345]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      form.status !== 'INACTIVE' ? 'translate-x-[22px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>
            </>
          )}
          {tab === 'finishedGoods' && (
            <>
              <Field label="Item Code (Auto-Suggested)">
                <input
                  className={`${inputClass} font-mono font-bold`}
                  placeholder="FG-001"
                  value={form.item_code || ''}
                  onChange={(e) => setForm({ ...form, item_code: e.target.value.toUpperCase() })}
                />
              </Field>

              <Field label="Product Name" required>
                <input
                  className={inputClass}
                  required
                  placeholder="e.g. 12 Inch Silver Laminated Paper Plate"
                  value={form.product_name || ''}
                  onChange={(e) => setForm({ ...form, product_name: e.target.value })}
                />
              </Field>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[13.5px] font-semibold text-slate-700">
                    Category <span className="text-red-600">*</span>
                  </label>
                  <div className="flex items-center gap-2.5 text-[12.5px] font-semibold">
                    <button
                      type="button"
                      onClick={() => { setFgCatMode('add'); setFgCatInput(''); }}
                      className="inline-flex items-center gap-1 text-[#1E5345] hover:text-[#174236] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add New
                    </button>
                    <button
                      type="button"
                      disabled={!form.category}
                      onClick={() => { setFgCatMode('edit'); setFgCatInput(form.category || ''); }}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0F1E36] cursor-pointer disabled:opacity-40"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={!form.category}
                      onClick={() => {
                        const target = form.category;
                        if (!target) return;
                        const remaining = fgCategories.filter((c) => c !== target);
                        setFgCategories(remaining);
                        setForm({ ...form, category: remaining[0] || '' });
                        setFgCatMode('none');
                        toast(`Removed category "${target}".`, 'info');
                      }}
                      className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>

                <select
                  className={selectClass}
                  required
                  value={form.category || ''}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {fgCategories.length === 0 ? (
                    <option value="">No categories — click + Add New</option>
                  ) : (
                    fgCategories.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))
                  )}
                </select>

                {fgCatMode !== 'none' && (
                  <div className="mt-2 flex items-center gap-2 bg-[#F2F8F5] border border-[#CBE2D7] rounded-lg p-2">
                    <input
                      type="text"
                      autoFocus
                      placeholder={fgCatMode === 'add' ? 'New category name...' : 'Rename category...'}
                      value={fgCatInput}
                      onChange={(e) => setFgCatInput(e.target.value)}
                      className={`${inputClass} py-1.5 text-[13.5px] flex-1`}
                    />
                    <Button
                      type="button"
                      variant="accent"
                      size="sm"
                      onClick={() => {
                        const clean = fgCatInput.trim();
                        if (!clean) return;
                        if (fgCatMode === 'add') {
                          setFgCategories((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
                          setForm({ ...form, category: clean });
                        } else {
                          const old = form.category;
                          setFgCategories((prev) =>
                            Array.from(new Set(prev.map((c) => (c === old ? clean : c))))
                          );
                          setForm({ ...form, category: clean });
                        }
                        setFgCatMode('none');
                        setFgCatInput('');
                      }}
                    >
                      Save
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => { setFgCatMode('none'); setFgCatInput(''); }}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Size">
                  <input
                    className={inputClass}
                    placeholder="e.g. 12 Inch / 750ml"
                    value={form.size || ''}
                    onChange={(e) => setForm({ ...form, size: e.target.value })}
                  />
                </Field>
                <Field label="Unit of Measure (UOM)" required>
                  <select
                    className={selectClass}
                    required
                    value={form.unit || 'PACK'}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  >
                    {DEFAULT_FG_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </Field>
              </div>

              <Field label="Product Description">
                <input
                  className={inputClass}
                  placeholder="GSM, packing count, lamination details..."
                  value={form.description || ''}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <Field label="Price / Unit (₹)">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className={inputClass}
                    value={form.price_per_unit ?? 0}
                    onChange={(e) => setForm({ ...form, price_per_unit: e.target.value })}
                  />
                </Field>
                <Field label="HSN Code">
                  <input
                    className={`${inputClass} font-mono`}
                    placeholder="4823"
                    value={form.HSN || ''}
                    onChange={(e) => setForm({ ...form, HSN: e.target.value })}
                  />
                </Field>
                <Field label="GST Rate %">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    className={inputClass}
                    value={form.GST_rate ?? 12}
                    onChange={(e) => setForm({ ...form, GST_rate: e.target.value })}
                  />
                </Field>
              </div>

              {/* Unit & Pack Configuration */}
              <div className="rounded-xl border border-[#DCE5E1] bg-[#F7FAF9] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#174236]">
                    Unit &amp; Pack Configuration
                  </p>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E6F0EC] text-[#174236] border border-[#C0E1D2] text-[11.5px] font-bold tabular-nums">
                    {formatPackConversionLabel(form.selling_unit || 'PCS', form.pieces_per_pack || 1)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field label="Base Unit">
                    <input className={`${inputClass} bg-white font-bold text-[#174236]`} readOnly value="PCS" />
                  </Field>
                  <Field label="Selling / Packaging Unit" required>
                    <select
                      className={selectClass}
                      value={form.selling_unit || 'PCS'}
                      onChange={(e) => {
                        const su = e.target.value;
                        setForm({
                          ...form,
                          selling_unit: su,
                          unit: su,
                          pieces_per_pack: su === 'PCS' ? 1 : (Number(form.pieces_per_pack) > 1 ? form.pieces_per_pack : 50),
                        });
                      }}
                    >
                      <option value="PCS">PCS</option>
                      <option value="PACK">PACK</option>
                      <option value="BOX">BOX</option>
                      <option value="BUNDLE">BUNDLE</option>
                    </select>
                  </Field>
                  <Field label={`Pieces Per ${form.selling_unit || 'Unit'}`} required>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      disabled={(form.selling_unit || 'PCS') === 'PCS'}
                      className={`${inputClass} ${(form.selling_unit || 'PCS') === 'PCS' ? 'bg-slate-100 text-slate-500' : ''}`}
                      value={(form.selling_unit || 'PCS') === 'PCS' ? 1 : (form.pieces_per_pack ?? 1)}
                      onChange={(e) => setForm({ ...form, pieces_per_pack: e.target.value })}
                    />
                  </Field>
                </div>
              </div>

              {editingFinishedGood && (
                <div className="rounded-xl border border-[#DCE5E1] bg-[#FAFDFB] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0F1E36]">
                      Bill of Materials (BOM) — {(editingFinishedGood.BOM_embedded || []).length} item{(editingFinishedGood.BOM_embedded || []).length === 1 ? '' : 's'}
                    </p>
                  </div>

                  {(editingFinishedGood.BOM_embedded || []).length > 0 && (
                    <div className="rounded-lg border border-[#DCE5E1] bg-white overflow-hidden">
                      <table className="w-full text-left border-collapse text-[12.5px]">
                        <thead>
                          <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                            <th className="px-3 py-2 font-bold">Raw Material</th>
                            <th className="px-3 py-2 font-bold text-right">Qty / Pc</th>
                            <th className="px-3 py-2 font-bold text-right">Wastage %</th>
                            <th className="px-3 py-2 font-bold text-right">Total Est. / Pc</th>
                            <th className="px-3 py-2 font-bold text-right w-16"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EDF2F0]">
                          {(editingFinishedGood.BOM_embedded || []).map((b, bIdx) => {
                            const mat = rawMaterials.find((m) => m.material_id === b.material_id);
                            const eff = effectiveConsumptionPerPiece(b.quantity_per_unit, b.wastage_percent);
                            return (
                              <tr key={bIdx}>
                                <td className="px-3 py-2 font-semibold text-[#0F1E36]">{b.material_name || mat?.material_name || b.material_id}</td>
                                <td className="px-3 py-2 text-right font-semibold text-[#17523F] tabular-nums">{b.quantity_per_unit} {b.unit || ''}</td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-600">{b.wastage_percent ?? 0}%</td>
                                <td className="px-3 py-2 text-right font-bold tabular-nums text-[#0F1E36]">{Number(eff.toFixed(6))} {b.unit || ''}</td>
                                <td className="px-3 py-2 text-right">
                                  <div className="inline-flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setBomForm({
                                          material_id: b.material_id,
                                          quantity_per_unit: String(b.quantity_per_unit ?? ''),
                                          unit: (b.unit || mat?.unit || 'KG').toUpperCase(),
                                          wastage_percent: b.wastage_percent ?? 0,
                                        })
                                      }
                                      title="Edit component"
                                      className="p-1 rounded text-slate-500 hover:text-[#174236] hover:bg-[#EAF4EF] cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleInlineRemoveBom(b.material_id)}
                                      title="Remove component"
                                      className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-1">
                    <div className="sm:col-span-5">
                      <label className="block text-[11.5px] font-bold uppercase text-slate-500 mb-1">Raw Material</label>
                      <select
                        className={`${selectClass} py-2 text-[13px]`}
                        value={bomForm.material_id}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const mat = rawMaterials.find((m) => m.material_id === nextId);
                          const existing = (editingFinishedGood.BOM_embedded || []).find((b) => b.material_id === nextId);
                          if (existing) {
                            setBomForm({
                              material_id: nextId,
                              quantity_per_unit: String(existing.quantity_per_unit ?? ''),
                              unit: (existing.unit || mat?.unit || 'KG').toUpperCase(),
                              wastage_percent: existing.wastage_percent ?? 0,
                            });
                          } else {
                            setBomForm({
                              material_id: nextId,
                              quantity_per_unit: '',
                              unit: (mat?.unit || bomForm.unit || 'KG').toUpperCase(),
                              wastage_percent: 0,
                            });
                          }
                        }}
                      >
                        <option value="">Select material</option>
                        {rawMaterials.map((m) => (
                          <option key={m.material_id} value={m.material_id}>{m.material_name} ({m.unit})</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11.5px] font-bold uppercase text-slate-500 mb-1">Qty / Unit</label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        placeholder="Enter qty"
                        className={`${inputClass} py-2 text-[13px]`}
                        value={bomForm.quantity_per_unit}
                        onChange={(e) => setBomForm({ ...bomForm, quantity_per_unit: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11.5px] font-bold uppercase text-slate-500 mb-1">Unit</label>
                      <input
                        list="pf-bom-inline-units"
                        placeholder="KG"
                        className={`${inputClass} py-2 text-[13px] uppercase font-semibold`}
                        value={bomForm.unit}
                        onChange={(e) => setBomForm({ ...bomForm, unit: e.target.value.toUpperCase() })}
                      />
                      <datalist id="pf-bom-inline-units">
                        <option value="KG" /><option value="GRAM" /><option value="ROLL" /><option value="SHEET" /><option value="PCS" /><option value="PACK" /><option value="BOX" /><option value="MTR" /><option value="LTR" />
                      </datalist>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11.5px] font-bold uppercase text-slate-500 mb-1">Waste %</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className={`${inputClass} py-2 text-[13px]`}
                        value={bomForm.wastage_percent}
                        onChange={(e) => setBomForm({ ...bomForm, wastage_percent: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button type="button" size="sm" variant="primary" onClick={handleInlineSaveBom}>
                      <Plus className="w-3.5 h-3.5" /> Add / Update BOM
                    </Button>
                  </div>
                </div>
              )}

              {editingFinishedGood && (
                <BomYieldCalculator
                  productId={editingFinishedGood.product_id}
                  bomItems={editingFinishedGood.BOM_embedded || []}
                  rawMaterials={rawMaterials}
                  branchId={activeBranchId}
                  sellingUnit={form.selling_unit || editingFinishedGood.selling_unit || editingFinishedGood.unit || 'PCS'}
                  piecesPerPack={form.pieces_per_pack ?? editingFinishedGood.pieces_per_pack ?? 1}
                />
              )}

              <div className="flex items-center justify-between pt-3 border-t border-[#E6ECE9]">
                <div>
                  <p className="text-[13px] font-bold uppercase tracking-wide text-[#0F1E36]">Record Activation Status</p>
                  <p className="text-[12.5px] text-slate-500">
                    {form.status === 'INACTIVE' ? 'Inactive (Record is disabled)' : 'Active (Record is enabled)'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.status !== 'INACTIVE'}
                  onClick={() => setForm({ ...form, status: form.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE' })}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    form.status !== 'INACTIVE' ? 'bg-[#1E5345]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      form.status !== 'INACTIVE' ? 'translate-x-[22px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>
            </>
          )}
          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => { setModalOpen(false); setEditingCustomer(null); }}>
              Cancel
            </Button>
            <Button variant="accent" type="submit">
              Save Record
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(bomModal)} onClose={() => setBomModal(null)} title={`Add/Update BOM — ${bomModal?.product_name || ''}`}>
        <form onSubmit={handleSaveBom} className="space-y-3">
          <Field label="Raw Material" required>
            <select
              className={selectClass}
              required
              value={bomForm.material_id}
              onChange={(e) => {
                const mat = rawMaterials.find((m) => m.material_id === e.target.value);
                setBomForm({
                  ...bomForm,
                  material_id: e.target.value,
                  unit: (mat?.unit || bomForm.unit || 'KG').toUpperCase(),
                });
              }}
            >
              <option value="">Select material</option>
              {rawMaterials.map((m) => <option key={m.material_id} value={m.material_id}>{m.material_name} ({m.unit})</option>)}
            </select>
          </Field>
          <Field label="Qty Per Unit & Unit" required>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                placeholder="e.g. 0.008"
                className="flex-1 min-w-0 px-3.5 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                value={bomForm.quantity_per_unit}
                onChange={(e) => setBomForm({ ...bomForm, quantity_per_unit: e.target.value })}
              />
              <input
                list="pf-bom-units"
                required
                placeholder="UNIT"
                className="w-[110px] shrink-0 px-3 py-2.5 text-[14px] font-semibold uppercase bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                value={bomForm.unit}
                onChange={(e) => setBomForm({ ...bomForm, unit: e.target.value.toUpperCase() })}
              />
              <datalist id="pf-bom-units">
                <option value="KG" />
                <option value="GRAM" />
                <option value="ROLL" />
                <option value="SHEET" />
                <option value="PCS" />
                <option value="PACK" />
                <option value="BOX" />
                <option value="MTR" />
                <option value="LTR" />
              </datalist>
            </div>
          </Field>
          <Field label="Wastage %"><input type="number" step="0.01" min="0" className={inputClass} value={bomForm.wastage_percent} onChange={(e) => setBomForm({ ...bomForm, wastage_percent: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setBomModal(null)}>Cancel</Button>
            <Button variant="primary" type="submit">Save Component</Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={Boolean(viewRecord)}
        onClose={() => setViewRecord(null)}
        title={
          viewRecord?.type === 'customers'
            ? `Customer — ${viewRecord.data.customer_name}`
            : viewRecord?.type === 'suppliers'
              ? `Supplier — ${viewRecord.data.supplier_name}`
              : viewRecord?.type === 'rawMaterials'
                ? `Raw Material — ${viewRecord.data.material_name}`
                : viewRecord?.type === 'finishedGoods'
                  ? `Finished Good — ${viewRecord.data.product_name}`
                  : 'Details'
        }
        width="max-w-xl"
      >
        {viewRecord?.type === 'customers' && (() => {
          const c = viewRecord.data;
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Customer Code</p><p className="font-mono font-bold text-[#174236] mt-0.5">{c.customer_code || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><CustomerStatusPill status={c.status} /></div></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Contact Person</p><p className="font-semibold text-slate-700 mt-0.5">{c.contact_person || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Type</p><p className="font-semibold text-slate-700 mt-0.5">{c.customer_type || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Phone</p><p className="font-semibold text-slate-700 mt-0.5">{c.phone || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Email</p><p className="font-semibold text-slate-700 mt-0.5 break-all">{c.email || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">GSTIN</p><p className="font-mono font-semibold text-slate-700 mt-0.5">{c.GSTIN || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">PAN</p><p className="font-mono font-semibold text-slate-700 mt-0.5">{c.PAN || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">City / State</p><p className="font-semibold text-slate-700 mt-0.5">{[c.city, c.state].filter(Boolean).join(', ') || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Credit Limit</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{formatINR(c.credit_limit || 0)}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Payment Terms</p><p className="font-semibold text-slate-700 mt-0.5">{c.payment_terms || '—'}</p></div>
                <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Address</p><p className="text-slate-700 mt-0.5">{c.address || '—'}</p></div>
              </div>
              <div className="flex justify-end gap-2">
                {can('customers:update') && (
                  <Button size="sm" variant="primary" onClick={() => { const idx = viewRecord.index; setViewRecord(null); openEditCustomer(c, idx); }}>
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setViewRecord(null)}>Close</Button>
              </div>
            </div>
          );
        })()}

        {viewRecord?.type === 'suppliers' && (() => {
          const s = viewRecord.data;
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Supplier Code</p><p className="font-mono font-bold text-[#174236] mt-0.5">{s.supplier_code || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><SupplierStatusPill status={s.status} /></div></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Contact Person</p><p className="font-semibold text-slate-700 mt-0.5">{s.contact_person || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Phone</p><p className="font-semibold text-slate-700 mt-0.5">{s.phone || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Email</p><p className="font-semibold text-slate-700 mt-0.5 break-all">{s.email || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">GSTIN</p><p className="font-mono font-semibold text-slate-700 mt-0.5">{s.GSTIN || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">City / State</p><p className="font-semibold text-slate-700 mt-0.5">{[s.city, s.state].filter(Boolean).join(', ') || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Payment Terms</p><p className="font-semibold text-slate-700 mt-0.5">{s.payment_terms || '—'}</p></div>
                <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Address</p><p className="text-slate-700 mt-0.5">{s.address || '—'}</p></div>
              </div>
              <div className="flex justify-end gap-2">
                {can('suppliers:update') && (
                  <Button size="sm" variant="primary" onClick={() => { const idx = viewRecord.index; setViewRecord(null); openEditSupplier(s, idx); }}>
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setViewRecord(null)}>Close</Button>
              </div>
            </div>
          );
        })()}

        {viewRecord?.type === 'rawMaterials' && (() => {
          const m = viewRecord.data;
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Item Code</p><p className="font-mono font-bold text-[#174236] mt-0.5">{m.item_code || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><SupplierStatusPill status={m.status || 'ACTIVE'} /></div></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Category</p><p className="font-semibold text-slate-700 mt-0.5">{m.category || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Unit (UOM)</p><p className="font-semibold text-slate-700 mt-0.5">{m.unit || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Price / Unit</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{formatINR(m.price_per_unit || 0)}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Reorder Level</p><p className="font-semibold text-slate-700 mt-0.5 tabular-nums">{m.reorder_level ?? 0} <span className="text-[11.5px] text-[#174236]">{m.unit || ''}</span></p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">HSN Code</p><p className="font-mono font-semibold text-slate-700 mt-0.5">{m.HSN || m.HSN_code || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">GST Rate</p><p className="font-semibold text-slate-700 mt-0.5">{m.GST_rate ?? 0}%</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Default Location</p><p className="font-semibold text-slate-700 mt-0.5">{m.default_location || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Current Stock</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{m.current_stock ?? 0} <span className="text-[11.5px] text-[#174236]">{m.unit || ''}</span></p></div>
                {m.description && (
                  <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Description</p><p className="text-slate-700 mt-0.5">{m.description}</p></div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                {can('raw_materials:update') && (
                  <Button size="sm" variant="primary" onClick={() => { const idx = viewRecord.index; setViewRecord(null); openEditMaterial(m, idx); }}>
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setViewRecord(null)}>Close</Button>
              </div>
            </div>
          );
        })()}

        {viewRecord?.type === 'finishedGoods' && (() => {
          const p = viewRecord.data;
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Item Code</p><p className="font-mono font-bold text-[#174236] mt-0.5">{p.item_code || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><SupplierStatusPill status={p.status || 'ACTIVE'} /></div></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Category</p><p className="font-semibold text-slate-700 mt-0.5">{p.category || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Size</p><p className="font-semibold text-slate-700 mt-0.5">{p.size || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Unit (UOM)</p><p className="font-semibold text-slate-700 mt-0.5">{p.unit || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Selling Price</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{formatINR(p.price_per_unit || 0)}</p></div>
                  <div><p className="text-[11px] font-bold uppercase text-slate-400">Pack Conversion</p><p className="font-bold text-[#174236] mt-0.5 tabular-nums">{formatPackConversionLabel(p.selling_unit || p.unit || 'PCS', p.pieces_per_pack || 1)}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">HSN Code</p><p className="font-mono font-semibold text-slate-700 mt-0.5">{p.HSN || p.HSN_code || '—'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">GST Rate</p><p className="font-semibold text-slate-700 mt-0.5">{p.GST_rate ?? 0}%</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Current Stock</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{p.current_stock ?? 0}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">BOM Components</p><p className="font-semibold text-slate-700 mt-0.5">{(p.BOM_embedded || []).length} item{(p.BOM_embedded || []).length === 1 ? '' : 's'}</p></div>
                {p.description && (
                  <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Description</p><p className="text-slate-700 mt-0.5">{p.description}</p></div>
                )}
              </div>
              {(p.BOM_embedded || []).length > 0 && (
                <div className="rounded-xl border border-[#DCE5E1] overflow-hidden">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                        <th className="px-3.5 py-2 font-bold">Material</th>
                        <th className="px-3.5 py-2 font-bold text-right">Qty / Unit</th>
                        <th className="px-3.5 py-2 font-bold text-right">Wastage %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {(p.BOM_embedded || []).map((b, idx) => (
                        <tr key={idx}>
                          <td className="px-3.5 py-2 font-semibold text-[#0F1E36]">{b.material_name || b.material_id}</td>
                          <td className="px-3.5 py-2 text-right tabular-nums">{b.quantity_per_unit} {b.unit || ''}</td>
                          <td className="px-3.5 py-2 text-right tabular-nums">{b.wastage_percent ?? 0}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(p.BOM_embedded || []).length > 0 && (
                <BomYieldCalculator
                  productId={p.product_id}
                  bomItems={p.BOM_embedded || []}
                  rawMaterials={rawMaterials}
                  branchId={activeBranchId}
                  sellingUnit={p.selling_unit || p.unit || 'PCS'}
                  piecesPerPack={p.pieces_per_pack ?? 1}
                />
              )}
              <div className="flex justify-end gap-2">
                {can('finished_goods:update') && (
                  <Button size="sm" variant="primary" onClick={() => { const idx = viewRecord.index; setViewRecord(null); openEditFinishedGood(p, idx); }}>
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setViewRecord(null)}>Close</Button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
