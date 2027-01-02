/**
 * @file Module 3: Purchase — Redesigned Purchase Orders (with View Detail modal),
 * GRN material receipt (pending inbound QC), and Supplier Outstanding + Payments.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Trash2,
  ShoppingBag,
  Eye,
  Search,
  Download,
  ExternalLink,
  IndianRupee,
  CheckCircle2,
  Wallet,
  FileText,
  PackageCheck,
  Paperclip,
  Replace,
} from 'lucide-react';
import { api } from '../../api/client.js';
import {
  fetchGrnAttachmentObjectUrl,
  formatFileSize,
  SupplierInvoiceUploader,
  uploadGrnAttachmentFile,
} from '../ui/SupplierInvoiceUploader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, CenteredLoader, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { SearchableSelect } from '../ui/SearchableSelect.jsx';
import { extractItems } from '../ui/LiveTable.jsx';
import { TransactionContextPanel } from '../ui/TransactionContextPanel.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

const PO_UNITS = ['KG', 'ROLL', 'SHEET', 'PACK', 'BOX', 'PCS', 'LTR'];

const todayStr = () => new Date().toISOString().slice(0, 10);
const plusDaysStr = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const downloadCsv = (filename, headers, rows) => {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export function PurchaseModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('pos');
  const [rows, setRows] = useState([]);
  const [allPos, setAllPos] = useState([]);
  const [allGrns, setAllGrns] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [locations, setLocations] = useState([]);
  const [approvedPos, setApprovedPos] = useState([]);
  const [supplierBalances, setSupplierBalances] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Search & filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Detail modals
  const [viewPo, setViewPo] = useState(null);
  const [viewGrn, setViewGrn] = useState(null);
  const [grnFile, setGrnFile] = useState(null);
  const [grnUploadProgress, setGrnUploadProgress] = useState(0);
  const [grnAttPreview, setGrnAttPreview] = useState({ url: '', mimeType: '', loading: false, error: '' });
  const [grnReplaceProgress, setGrnReplaceProgress] = useState(0);
  const [grnAttBusy, setGrnAttBusy] = useState(false);
  const grnReplaceInputRef = useRef(null);
  const [viewSupHistory, setViewSupHistory] = useState(null);
  const [viewSupLoading, setViewSupLoading] = useState(false);

  // Create PO modal
  const [poOpen, setPoOpen] = useState(false);
  const [poSaving, setPoSaving] = useState(false);
  const [poForm, setPoForm] = useState({
    supplier_id: '',
    po_date: todayStr(),
    expected_delivery_date: plusDaysStr(7),
    delivery_location: '',
    gst_treatment: 'TAXABLE',
    gst_rate: 18,
    discount_type: 'FIXED',
    discount_value: 0,
    freight_charges: 0,
    insurance_charges: 0,
    other_charges_label: '',
    other_charges_amount: 0,
    auto_round_off: true,
    items: [{ material_id: '', ordered_qty: '', unit: 'KG', unit_price: '' }],
  });

  // Create GRN modal
  const [grnOpen, setGrnOpen] = useState(false);
  const [grnSaving, setGrnSaving] = useState(false);
  const [grnForm, setGrnForm] = useState({
    po_id: '',
    received_date: todayStr(),
    supplier_bill_number: '',
    supplier_bill_date: todayStr(),
    default_location_id: '',
    bill_amount_override: '',
    items: [
      {
        material_id: '',
        received_qty: '',
        location_id: '',
        is_roll_based: false,
        roll_number: '',
      },
    ],
  });

  // Quick Add Stock Location modal (used in Create GRN & Create PO)
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [locSaving, setLocSaving] = useState(false);
  const [locTarget, setLocTarget] = useState(null); // null = GRN default, number = GRN item index, 'PO' = PO delivery_location
  const [newLoc, setNewLoc] = useState({
    location_name: '',
    location_code: '',
    location_type: 'RAW_MATERIAL_STORE',
    description: '',
  });

  // Record Supplier Payment modal
  const [payOpen, setPayOpen] = useState(false);
  const [paySaving, setPaySaving] = useState(false);
  const [payForm, setPayForm] = useState({
    supplier_id: '',
    amount: '',
    payment_mode: 'BANK_TRANSFER',
    grn_id: '',
    allocated_amount: '',
  });

  const loadRefs = useCallback(async () => {
    try {
      const [supRes, matRes, locRes, poRes, grnRes] = await Promise.all([
        api.get('/suppliers', { params: { limit: 100 } }),
        api.get('/raw-materials', { params: { limit: 100 } }),
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }),
        api.get('/purchase-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/grns', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
      ]);
      const pos = extractItems(poRes);
      const supList = extractItems(supRes);
      setSuppliers(supList);
      setMaterials(extractItems(matRes));
      setLocations(extractItems(locRes));
      setAllPos(pos);
      setAllGrns(extractItems(grnRes));
      setApprovedPos(pos.filter((p) => ['APPROVED', 'PARTIALLY_RECEIVED'].includes(p.status)));
      if (supList.length > 0) {
        const balances = await Promise.all(
          supList.map(async (s) => {
            try {
              const detail = await api.get(`/suppliers/${s.supplier_id}`);
              return { ...s, ...(detail.data?.balance || {}) };
            } catch {
              return s;
            }
          })
        );
        setSupplierBalances(balances);
      } else {
        setSupplierBalances([]);
      }
    } catch {
      // handled per tab
    }
  }, [activeBranchId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'pos') {
        const list = extractItems(await api.get('/purchase-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }));
        setRows(list);
        setAllPos(list);
      } else if (tab === 'grns') {
        const list = extractItems(await api.get('/grns', { params: { branch_id: activeBranchId || undefined, limit: 100 } }));
        setRows(list);
        setAllGrns(list);
      } else {
        const list = extractItems(await api.get('/suppliers', { params: { limit: 100 } }));
        const balances = await Promise.all(
          list.map(async (s) => {
            const detail = await api.get(`/suppliers/${s.supplier_id}`);
            return { ...s, ...(detail.data?.balance || {}) };
          })
        );
        setSupplierBalances(balances);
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
    setSearch('');
    setStatusFilter('ALL');
    load();
    loadRefs();
  }, [load, loadRefs]);

  const supplierNameById = useCallback(
    (id) => suppliers.find((s) => s.supplier_id === id)?.supplier_name || id || '—',
    [suppliers]
  );

  const poNumberById = useCallback(
    (id) => allPos.find((p) => p.po_id === id)?.po_number || id || '—',
    [allPos]
  );

  const locationNameById = useCallback(
    (id) => locations.find((l) => l.location_id === id)?.location_name || id || '—',
    [locations]
  );

  // ---------------- PO Helpers ----------------
  const openCreatePo = () => {
    const firstMat = materials[0];
    const firstLoc = locations[0];
    setPoForm({
      supplier_id: suppliers[0]?.supplier_id || '',
      po_date: todayStr(),
      expected_delivery_date: plusDaysStr(7),
      delivery_location: firstLoc ? `${firstLoc.location_code || ''} — ${firstLoc.location_name}`.replace(/^ — /, '') : '',
      gst_treatment: 'TAXABLE',
      gst_rate: firstMat?.GST_rate ?? 18,
      discount_type: 'FIXED',
      discount_value: 0,
      freight_charges: 0,
      insurance_charges: 0,
      other_charges_label: '',
      other_charges_amount: 0,
      auto_round_off: true,
      items: [
        {
          material_id: firstMat?.material_id || '',
          ordered_qty: '',
          unit: (firstMat?.unit || 'KG').toUpperCase(),
          unit_price: firstMat?.price_per_unit || '',
        },
      ],
    });
    setPoOpen(true);
  };

  const updatePoItem = (idx, patch) => {
    setPoForm((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const addPoItem = () => {
    const firstMat = materials[0];
    setPoForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          material_id: firstMat?.material_id || '',
          ordered_qty: '',
          unit: (firstMat?.unit || 'KG').toUpperCase(),
          unit_price: firstMat?.price_per_unit || '',
        },
      ],
    }));
  };

  const removePoItem = (idx) => {
    setPoForm((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== idx) : prev.items,
    }));
  };

  const poCalc = useMemo(() => {
    let itemsSubtotal = 0;
    const unitTotals = {};
    for (const item of poForm.items) {
      const qty = Number(item.ordered_qty || 0);
      const rate = Number(item.unit_price || 0);
      itemsSubtotal += qty * rate;
      if (qty > 0) {
        const u = item.unit || 'KG';
        unitTotals[u] = (unitTotals[u] || 0) + qty;
      }
    }
    const discountRaw = Number(poForm.discount_value || 0);
    const discountAmt = poForm.discount_type === 'PERCENT'
      ? (itemsSubtotal * Math.min(Math.max(discountRaw, 0), 100)) / 100
      : Math.min(Math.max(discountRaw, 0), itemsSubtotal);
    const taxableValue = Math.max(0, itemsSubtotal - discountAmt);
    const gstRate = poForm.gst_treatment === 'EXEMPT' ? 0 : Number(poForm.gst_rate || 0);
    const gstAmt = (taxableValue * gstRate) / 100;
    const extraCharges =
      Number(poForm.freight_charges || 0) +
      Number(poForm.insurance_charges || 0) +
      Number(poForm.other_charges_amount || 0);
    const preRound = taxableValue + gstAmt + extraCharges;
    const grandTotal = poForm.auto_round_off ? Math.round(preRound) : preRound;
    const roundOff = grandTotal - preRound;
    const qtySummary = Object.entries(unitTotals)
      .map(([u, q]) => `${Number(q.toFixed(3))} ${u}`)
      .join(' + ') || '0';
    return { itemsSubtotal, discountAmt, taxableValue, gstRate, gstAmt, extraCharges, roundOff, grandTotal, qtySummary };
  }, [poForm]);

  const submitPo = async (autoApprove = false) => {
    if (!poForm.supplier_id) {
      toast('Please select a supplier.', 'error');
      return;
    }
    const validItems = poForm.items.filter((i) => i.material_id && Number(i.ordered_qty) > 0);
    if (validItems.length === 0) {
      toast('Please add at least one raw material with a quantity greater than 0.', 'error');
      return;
    }
    setPoSaving(true);
    try {
      const created = await api.post('/purchase-orders', {
        branch_id: activeBranchId,
        supplier_id: poForm.supplier_id,
        po_date: poForm.po_date,
        expected_delivery_date: poForm.expected_delivery_date || null,
        delivery_location: poForm.delivery_location,
        gst_treatment: poForm.gst_treatment,
        discount_type: poForm.discount_type,
        discount_value: Number(poForm.discount_value || 0),
        freight_charges: Number(poForm.freight_charges || 0),
        insurance_charges: Number(poForm.insurance_charges || 0),
        other_charges_label: poForm.other_charges_label,
        other_charges_amount: Number(poForm.other_charges_amount || 0),
        auto_round_off: poForm.auto_round_off,
        items_embedded: validItems.map((i) => ({
          material_id: i.material_id,
          unit: i.unit,
          ordered_qty: Number(i.ordered_qty),
          unit_price: Number(i.unit_price || 0),
          gst_rate: poForm.gst_treatment === 'EXEMPT' ? 0 : Number(poForm.gst_rate || 0),
        })),
      });
      if (autoApprove && created?.data?.po_id && can('purchase_orders:approve')) {
        await api.post(`/purchase-orders/${created.data.po_id}/approve`);
        toast('Purchase order created and approved.');
      } else {
        toast('Purchase order saved as draft.');
      }
      setPoOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setPoSaving(false);
    }
  };

  const approvePo = async (poId) => {
    const ok = await askConfirm({ title: 'Approve Purchase Order?', message: 'Approved POs become eligible for GRN material receipt.', confirmLabel: 'Approve' });
    if (!ok) return;
    try {
      await api.post(`/purchase-orders/${poId}/approve`);
      toast('Purchase order approved.');
      setViewPo(null);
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
      setViewPo(null);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // ---------------- GRN Helpers ----------------
  const buildGrnItemsFromPo = useCallback((po, fallbackLocId = '') => {
    const pendingItems = (po?.items_embedded || []).filter((i) => Number(i.pending_qty ?? (Number(i.ordered_qty || 0) - Number(i.received_qty || 0))) > 0);
    if (pendingItems.length > 0) {
      return pendingItems.map((i) => {
        const pending = Number(i.pending_qty ?? (Number(i.ordered_qty || 0) - Number(i.received_qty || 0)));
        return {
          material_id: i.material_id,
          received_qty: String(pending),
          location_id: fallbackLocId,
          is_roll_based: false,
          roll_number: '',
        };
      });
    }
    const first = po?.items_embedded?.[0];
    return [
      {
        material_id: first?.material_id || '',
        received_qty: '',
        location_id: fallbackLocId,
        is_roll_based: false,
        roll_number: '',
      },
    ];
  }, []);

  const openCreateGrn = () => {
    const firstPo = approvedPos[0];
    const firstLocId = locations[0]?.location_id || '';
    setGrnForm({
      po_id: firstPo?.po_id || '',
      received_date: todayStr(),
      supplier_bill_number: '',
      supplier_bill_date: todayStr(),
      default_location_id: firstLocId,
      bill_amount_override: '',
      items: buildGrnItemsFromPo(firstPo, firstLocId),
    });
    setGrnFile(null);
    setGrnUploadProgress(0);
    setGrnOpen(true);
  };

  const selectedPo = approvedPos.find((p) => p.po_id === grnForm.po_id);

  const updateGrnItem = (idx, patch) => {
    setGrnForm((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const addGrnItem = () => {
    const usedIds = new Set(grnForm.items.map((i) => i.material_id));
    const nextPoItem = (selectedPo?.items_embedded || []).find(
      (i) => !usedIds.has(i.material_id) && Number(i.pending_qty ?? (Number(i.ordered_qty || 0) - Number(i.received_qty || 0))) > 0
    ) || selectedPo?.items_embedded?.[0];
    const pending = nextPoItem
      ? Number(nextPoItem.pending_qty ?? (Number(nextPoItem.ordered_qty || 0) - Number(nextPoItem.received_qty || 0)))
      : '';
    setGrnForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          material_id: nextPoItem?.material_id || '',
          received_qty: pending > 0 ? String(pending) : '',
          location_id: prev.default_location_id || locations[0]?.location_id || '',
          is_roll_based: false,
          roll_number: '',
        },
      ],
    }));
  };

  const removeGrnItem = (idx) => {
    setGrnForm((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== idx) : prev.items,
    }));
  };

  const grnCalc = useMemo(() => {
    let itemsSubtotal = 0;
    let gstAmt = 0;
    const unitTotals = {};
    for (const item of grnForm.items) {
      const poLine = selectedPo?.items_embedded?.find((l) => l.material_id === item.material_id);
      const qty = Number(item.received_qty || 0);
      if (qty <= 0 || !poLine) continue;
      const rate = Number(poLine.unit_price || 0);
      const gstRate = Number(poLine.gst_rate || 0);
      const lineSub = qty * rate;
      itemsSubtotal += lineSub;
      gstAmt += (lineSub * gstRate) / 100;
      const u = poLine.unit || 'UNIT';
      unitTotals[u] = (unitTotals[u] || 0) + qty;
    }
    const calculatedTotal = itemsSubtotal + gstAmt;
    const finalBillAmount =
      grnForm.bill_amount_override !== '' && grnForm.bill_amount_override !== null
        ? Number(grnForm.bill_amount_override)
        : Number(calculatedTotal.toFixed(2));
    const qtySummary = Object.entries(unitTotals)
      .map(([u, q]) => `${Number(q.toFixed(3))} ${u}`)
      .join(' + ') || '0';
    return { itemsSubtotal, gstAmt, calculatedTotal, finalBillAmount, qtySummary };
  }, [grnForm, selectedPo]);

  const handleCreateGrn = async (e) => {
    e.preventDefault();
    if (!grnForm.po_id) {
      toast('Please select an approved purchase order.', 'error');
      return;
    }
    const validItems = grnForm.items.filter((i) => i.material_id && Number(i.received_qty) > 0);
    if (validItems.length === 0) {
      toast('Please add at least one material with received quantity greater than 0.', 'error');
      return;
    }
    for (const i of validItems) {
      if (i.is_roll_based && !String(i.roll_number || '').trim()) {
        toast('Please enter a roll number for all roll-based materials.', 'error');
        return;
      }
    }
    setGrnSaving(true);
    try {
      const createRes = await api.post('/grns', {
        branch_id: activeBranchId,
        po_id: grnForm.po_id,
        received_date: grnForm.received_date,
        supplier_bill_number: grnForm.supplier_bill_number.trim(),
        supplier_bill_date: grnForm.supplier_bill_date,
        bill_amount: grnCalc.finalBillAmount,
        received_items_embedded: validItems.map((i) => {
          const qty = Number(i.received_qty);
          return {
            material_id: i.material_id,
            received_qty: qty,
            is_roll_based: i.is_roll_based,
            location_id: i.location_id || grnForm.default_location_id || undefined,
            ...(i.is_roll_based && i.roll_number
              ? { rolls: [{ roll_number: i.roll_number.trim(), received_weight: qty }] }
              : {}),
          };
        }),
      });
      const createdGrnId = createRes?.data?.grn?.grn_id || createRes?.data?.grn_id;
      if (grnFile && createdGrnId) {
        try {
          await uploadGrnAttachmentFile(createdGrnId, grnFile, {
            branchId: activeBranchId,
            onProgress: (p) => setGrnUploadProgress(p),
          });
          toast('GRN created and supplier invoice attached.');
        } catch (uploadErr) {
          toast(`GRN created, but attachment upload failed: ${uploadErr.message}`, 'error');
        }
      } else {
        toast('GRN created (pending inbound QC).');
      }
      setGrnFile(null);
      setGrnUploadProgress(0);
      setGrnOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setGrnSaving(false);
    }
  };

  const openViewGrn = async (r) => {
    setViewGrn(r);
    setGrnReplaceProgress(0);
    if (grnAttPreview.url) URL.revokeObjectURL(grnAttPreview.url);
    if (!r?.supplier_invoice_attachment) {
      setGrnAttPreview({ url: '', mimeType: '', loading: false, error: '' });
      return;
    }
    setGrnAttPreview({ url: '', mimeType: r.supplier_invoice_attachment.mime_type || '', loading: true, error: '' });
    try {
      const { objectUrl, mimeType } = await fetchGrnAttachmentObjectUrl(r.grn_id);
      setGrnAttPreview({ url: objectUrl, mimeType: mimeType || r.supplier_invoice_attachment.mime_type || '', loading: false, error: '' });
    } catch (err) {
      setGrnAttPreview({ url: '', mimeType: '', loading: false, error: err.message });
    }
  };

  const closeViewGrn = () => {
    if (grnAttPreview.url) URL.revokeObjectURL(grnAttPreview.url);
    setGrnAttPreview({ url: '', mimeType: '', loading: false, error: '' });
    setViewGrn(null);
  };

  const handleDownloadGrnAtt = async (grn) => {
    try {
      const { objectUrl } = await fetchGrnAttachmentObjectUrl(grn.grn_id, { download: true });
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = grn.supplier_invoice_attachment?.original_name || `${grn.grn_number}_invoice`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleReplaceGrnAtt = async (file) => {
    if (!file || !viewGrn) return;
    setGrnAttBusy(true);
    setGrnReplaceProgress(0);
    try {
      const updated = await uploadGrnAttachmentFile(viewGrn.grn_id, file, {
        branchId: viewGrn.branch_id || activeBranchId,
        onProgress: (p) => setGrnReplaceProgress(p),
      });
      toast('Supplier invoice attachment saved.');
      await openViewGrn(updated);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setGrnAttBusy(false);
    }
  };

  const handleRemoveGrnAtt = async () => {
    if (!viewGrn) return;
    const ok = await askConfirm({
      title: 'Remove Supplier Invoice Attachment?',
      message: 'This detaches the file from the GRN while preserving history in audit logs.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    setGrnAttBusy(true);
    try {
      const res = await api.delete(`/grns/${viewGrn.grn_id}/attachment`);
      toast('Attachment removed from GRN.', 'info');
      await openViewGrn(res?.data || { ...viewGrn, supplier_invoice_attachment: null });
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setGrnAttBusy(false);
    }
  };

  // ---------------- Quick Add Location Helper ----------------
  const openAddLocation = (target = null) => {
    setLocTarget(target);
    setNewLoc({
      location_name: '',
      location_code: '',
      location_type: 'RAW_MATERIAL_STORE',
      description: '',
    });
    setLocModalOpen(true);
  };

  const handleAddLocation = async (e) => {
    e.preventDefault();
    const name = newLoc.location_name.trim();
    if (name.length < 2) {
      toast('Location name must be at least 2 characters.', 'error');
      return;
    }
    const code = (
      newLoc.location_code.trim() ||
      name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20)
    ).toUpperCase();
    if (!code) {
      toast('Please enter a valid location code.', 'error');
      return;
    }
    setLocSaving(true);
    try {
      const res = await api.post('/stock-locations', {
        branch_id: activeBranchId,
        location_name: name,
        location_code: code,
        location_type: newLoc.location_type || 'RAW_MATERIAL_STORE',
        description: newLoc.description.trim(),
      });
      const created = res?.data;
      if (created?.location_id) {
        setLocations((prev) => [...prev, created]);
        if (locTarget === 'PO') {
          setPoForm((prev) => ({
            ...prev,
            delivery_location: created.location_code
              ? `${created.location_code} — ${created.location_name}`
              : created.location_name,
          }));
        } else if (typeof locTarget === 'number') {
          setGrnForm((prev) => ({
            ...prev,
            items: prev.items.map((it, i) => (i === locTarget ? { ...it, location_id: created.location_id } : it)),
          }));
        } else {
          setGrnForm((prev) => ({
            ...prev,
            default_location_id: created.location_id,
            items: prev.items.map((it) => ({ ...it, location_id: it.location_id || created.location_id })),
          }));
        }
        toast(`Location "${created.location_name}" added.`);
      }
      setLocModalOpen(false);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLocSaving(false);
    }
  };

  const openSupplierHistory = async (supplierRow) => {
    setViewSupLoading(true);
    setViewSupHistory({ supplier: supplierRow, balance: supplierRow, grns: [], payments: [], returns: [] });
    try {
      const res = await api.get(`/suppliers/${supplierRow.supplier_id}/history`);
      setViewSupHistory(res?.data || { supplier: supplierRow, balance: supplierRow, grns: [], payments: [], returns: [] });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setViewSupLoading(false);
    }
  };

  // ---------------- Payment Helpers ----------------
  const openPaymentModal = (presetSupplier = null) => {
    setPayForm({
      supplier_id: presetSupplier?.supplier_id || suppliers[0]?.supplier_id || '',
      amount: presetSupplier?.outstanding_balance > 0 ? String(presetSupplier.outstanding_balance) : '',
      payment_mode: 'BANK_TRANSFER',
      grn_id: '',
      allocated_amount: '',
    });
    setPayOpen(true);
  };

  const handleSupplierPayment = async (e) => {
    e.preventDefault();
    setPaySaving(true);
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
    } finally {
      setPaySaving(false);
    }
  };

  // ---------------- Filtered Rows ----------------
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab !== 'outstanding' && statusFilter !== 'ALL' && String(r.status || '').toUpperCase() !== statusFilter) return false;
      if (!q) return true;
      if (tab === 'pos') {
        return (
          String(r.po_number || '').toLowerCase().includes(q) ||
          supplierNameById(r.supplier_id).toLowerCase().includes(q) ||
          String(r.delivery_location || '').toLowerCase().includes(q)
        );
      }
      if (tab === 'grns') {
        return (
          String(r.grn_number || '').toLowerCase().includes(q) ||
          poNumberById(r.po_id).toLowerCase().includes(q) ||
          String(r.supplier_bill_number || '').toLowerCase().includes(q)
        );
      }
      return (
        String(r.supplier_name || '').toLowerCase().includes(q) ||
        String(r.supplier_code || '').toLowerCase().includes(q)
      );
    });
  }, [rows, tab, search, statusFilter, supplierNameById, poNumberById]);

  const outstandingTotals = useMemo(() => {
    const source = tab === 'outstanding' ? rows : supplierBalances;
    return source.reduce(
      (acc, r) => ({
        billed: acc.billed + Number(r.total_billed || 0),
        paid: acc.paid + Number(r.total_paid || 0),
        outstanding: acc.outstanding + Number(r.outstanding_balance || 0),
      }),
      { billed: 0, paid: 0, outstanding: 0 }
    );
  }, [tab, rows, supplierBalances]);

  const handleExport = () => {
    if (tab === 'pos') {
      downloadCsv(
        'purchase_orders.csv',
        ['PO #', 'Date', 'Supplier', 'Items', 'Delivery Location', 'Amount', 'Status'],
        filteredRows.map((r) => [r.po_number, formatDate(r.po_date), supplierNameById(r.supplier_id), (r.items_embedded || []).length, r.delivery_location || '', r.total_amount, r.status])
      );
    } else if (tab === 'grns') {
      downloadCsv(
        'grns.csv',
        ['GRN #', 'Date', 'PO #', 'Supplier Bill #', 'Bill Amount', 'Status'],
        filteredRows.map((r) => [r.grn_number, formatDate(r.received_date), poNumberById(r.po_id), r.supplier_bill_number, r.bill_amount, r.status])
      );
    } else {
      downloadCsv(
        'supplier_outstanding.csv',
        ['Supplier', 'Code', 'Total Billed', 'Paid', 'Returns', 'Outstanding'],
        filteredRows.map((r) => [r.supplier_name, r.supplier_code || '', r.total_billed || 0, r.total_paid || 0, r.total_purchase_returns || 0, r.outstanding_balance || 0])
      );
    }
  };

  return (
    <div className="space-y-5 animate-pf-in">
      <PageHeader
        title="Purchase"
        subtitle="Purchase orders, GRN material receipt, and supplier outstanding & payments."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => { load(); loadRefs(); }} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            {tab === 'pos' && can('purchase_orders:create') && (
              <Button variant="accent" size="sm" onClick={openCreatePo}><Plus className="w-4 h-4" /> New PO</Button>
            )}
            {tab === 'grns' && can('grn:create') && (
              <Button variant="accent" size="sm" onClick={openCreateGrn}><Plus className="w-4 h-4" /> Create GRN</Button>
            )}
            {tab === 'outstanding' && can('payments:create') && (
              <Button variant="accent" size="sm" onClick={() => openPaymentModal()}><Plus className="w-4 h-4" /> Record Payment</Button>
            )}
          </div>
        }
      />

      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'pos', label: 'Purchase Orders' },
          { id: 'grns', label: 'GRN' },
          { id: 'outstanding', label: 'Supplier Outstanding' },
        ]}
      />

      {/* Purchase Order Summary KPI Cards */}
      {tab === 'pos' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-[#DCE5E1] p-5 flex items-center justify-between shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
            <div>
              <p className="text-[12.5px] font-semibold text-slate-500">Total Billed</p>
              <p className="mt-1 text-[26px] font-extrabold text-[#0F1E36] tabular-nums">{formatINR(outstandingTotals.billed)}</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#DCE5E1] p-5 flex items-center justify-between shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
            <div>
              <p className="text-[12.5px] font-semibold text-slate-500">Total Paid</p>
              <p className="mt-1 text-[26px] font-extrabold text-[#17523F] tabular-nums">{formatINR(outstandingTotals.paid)}</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#EAF6F0] text-[#17523F] border border-[#C0E1D2] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#DCE5E1] p-5 flex items-center justify-between shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
            <div>
              <p className="text-[12.5px] font-semibold text-slate-500">Total Outstanding</p>
              <p className="mt-1 text-[26px] font-extrabold text-amber-700 tabular-nums">{formatINR(outstandingTotals.outstanding)}</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-xl border border-[#DCE5E1] p-3.5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'pos' ? 'Search PO #, supplier, location...' : tab === 'grns' ? 'Search GRN #, PO #, bill #...' : 'Search supplier...'}
            className={`${inputClass} pl-10 py-2`}
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {tab === 'pos' && (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${selectClass} w-44 py-2`}>
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="APPROVED">Approved</option>
              <option value="PARTIALLY_RECEIVED">Partially Received</option>
              <option value="RECEIVED">Received</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          )}
          {tab === 'grns' && (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${selectClass} w-44 py-2`}>
              <option value="ALL">All Statuses</option>
              <option value="PENDING_QC">Pending QC</option>
              <option value="QC_APPROVED">QC Approved</option>
              <option value="PARTIALLY_APPROVED">Partially Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          )}
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-[14px] text-red-700">{error}</div>
      )}

      {/* Main Tables */}
      <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
        <div className="overflow-x-auto no-scrollbar">
          {tab === 'pos' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500">
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">PO #</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Date</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Supplier</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Items</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Delivery</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Amount</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0]">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-6 text-center">
                      {loading ? (
                        <CenteredLoader label="Loading..." minHeight="min-h-[160px]" />
                      ) : (
                        <>
                          <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-[14.5px] font-semibold text-[#0F1E36]">No purchase orders found</p>
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => (
                    <tr key={r.po_id} className="hover:bg-[#F7FAF8] transition-colors">
                      <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-[#174236] whitespace-nowrap">{r.po_number}</td>
                      <td className="px-4 py-3.5 text-[13px] text-slate-600 whitespace-nowrap">{formatDate(r.po_date)}</td>
                      <td className="px-4 py-3.5 text-[14px] font-bold text-[#0F1E36] whitespace-nowrap">{supplierNameById(r.supplier_id)}</td>
                      <td className="px-4 py-3.5 text-[13px] text-slate-600 whitespace-nowrap">{(r.items_embedded || []).length} item{(r.items_embedded || []).length === 1 ? '' : 's'}</td>
                      <td className="px-4 py-3.5 text-[13px] text-slate-600 max-w-[160px] truncate">{r.delivery_location || '—'}</td>
                      <td className="px-4 py-3.5 text-[14px] font-bold text-[#0F1E36] text-right tabular-nums whitespace-nowrap">{formatINR(r.total_amount)}</td>
                      <td className="px-4 py-3.5"><StatusText status={r.status} /></td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setViewPo(r)}
                            className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
                          </button>
                          {r.status === 'DRAFT' && can('purchase_orders:approve') && (
                            <button
                              type="button"
                              onClick={() => approvePo(r.po_id)}
                              className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
                            >
                              Approve
                            </button>
                          )}
                          {['DRAFT', 'APPROVED'].includes(r.status) && can('purchase_orders:cancel') && (
                            <button
                              type="button"
                              onClick={() => cancelPo(r.po_id)}
                              className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 cursor-pointer whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'grns' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500">
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">GRN #</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Date</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">PO #</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Supplier Bill #</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Items</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Bill Amount</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0]">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-6 text-center">
                      {loading ? (
                        <CenteredLoader label="Loading..." minHeight="min-h-[160px]" />
                      ) : (
                        <>
                          <PackageCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-[14.5px] font-semibold text-[#0F1E36]">No GRN records found</p>
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => (
                    <tr key={r.grn_id} className="hover:bg-[#F7FAF8] transition-colors">
                      <td className="px-4 py-3.5 font-mono text-[13px] font-bold text-[#174236] whitespace-nowrap">{r.grn_number}</td>
                      <td className="px-4 py-3.5 text-[13px] text-slate-600 whitespace-nowrap">{formatDate(r.received_date)}</td>
                      <td className="px-4 py-3.5 font-mono text-[13px] font-semibold text-[#0F1E36] whitespace-nowrap">{poNumberById(r.po_id)}</td>
                      <td className="px-4 py-3.5 text-[13.5px] text-slate-700 whitespace-nowrap">{r.supplier_bill_number || '—'}</td>
                      <td className="px-4 py-3.5 text-[13px] text-slate-600 whitespace-nowrap">{(r.received_items_embedded || []).length} item{(r.received_items_embedded || []).length === 1 ? '' : 's'}</td>
                      <td className="px-4 py-3.5 text-[14px] font-bold text-[#0F1E36] text-right tabular-nums whitespace-nowrap">{formatINR(r.bill_amount)}</td>
                      <td className="px-4 py-3.5"><StatusText status={r.status} /></td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openViewGrn(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'outstanding' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500">
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Supplier</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Code</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Total Billed</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Paid</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Returns</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Adjustments</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Outstanding</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0]">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-6 text-center">
                      {loading ? (
                        <CenteredLoader label="Loading..." minHeight="min-h-[160px]" />
                      ) : (
                        <>
                          <Wallet className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-[14.5px] font-semibold text-[#0F1E36]">No suppliers found</p>
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => (
                    <tr key={r.supplier_id} className="hover:bg-[#F7FAF8] transition-colors">
                      <td className="px-4 py-3.5 text-[14px] font-bold text-[#0F1E36] whitespace-nowrap">{r.supplier_name}</td>
                      <td className="px-4 py-3.5 font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap">{r.supplier_code || '—'}</td>
                      <td className="px-4 py-3.5 text-[13.5px] text-slate-700 text-right tabular-nums whitespace-nowrap">{formatINR(r.total_billed || 0)}</td>
                      <td className="px-4 py-3.5 text-[13.5px] font-semibold text-[#17523F] text-right tabular-nums whitespace-nowrap">{formatINR(r.total_paid || 0)}</td>
                      <td className="px-4 py-3.5 text-[13.5px] text-slate-600 text-right tabular-nums whitespace-nowrap">{formatINR(r.total_purchase_returns || 0)}</td>
                      <td className="px-4 py-3.5 text-right align-top">
                        {(() => {
                          const netAdj = Number(r.total_credit_adjustments || 0) - Number(r.total_debit_adjustments || 0);
                          const adjList = Array.isArray(r.adjustments) ? r.adjustments : [];
                          if (netAdj === 0 && adjList.length === 0) {
                            return <span className="text-[13px] text-slate-400">₹0.00</span>;
                          }
                          return (
                            <div className="space-y-0.5">
                              <div className={`text-[13px] font-bold tabular-nums whitespace-nowrap ${netAdj > 0 ? 'text-amber-700' : netAdj < 0 ? 'text-[#17523F]' : 'text-slate-600'}`}>
                                {netAdj > 0 ? '+' : ''}{formatINR(netAdj)}
                              </div>
                              {adjList.map((a, aIdx) => (
                                <div key={aIdx} className="text-[11px] text-slate-500 max-w-[190px] ml-auto leading-snug" title={a.reason}>
                                  {a.reason || a.adjustment_type} ({a.adjustment_type === 'SUPPLIER_CREDIT' ? '+' : '−'}{formatINR(a.amount)})
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </td>
                      <td className={`px-4 py-3.5 text-[14px] font-extrabold text-right tabular-nums whitespace-nowrap ${(r.outstanding_balance || 0) > 0 ? 'text-amber-700' : 'text-[#17523F]'}`}>
                        {formatINR(r.outstanding_balance || 0)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {(() => {
                          const out = Number(r.outstanding_balance || 0);
                          const billed = Number(r.total_billed || 0);
                          const paid = Number(r.total_paid || 0);
                          if ((billed > 0 || paid > 0) && out <= 0.01) {
                            return <StatusText status="PAID" />;
                          }
                          if (paid > 0 && out > 0.01) {
                            return <StatusText status="PARTIAL" />;
                          }
                          if (out > 0.01) {
                            return <StatusText status="PENDING" />;
                          }
                          return <span className="text-[12.5px] text-slate-400">—</span>;
                        })()}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openSupplierHistory(r)}
                            className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#2F6F5E]" /> View
                          </button>
                          {can('payments:create') && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(r)}
                              className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
                            >
                              Record Payment
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-5 py-3 border-t border-[#E6ECE9] bg-[#F8FBFA] text-[13px] text-slate-500 font-medium">
          Showing <strong className="text-[#0F1E36]">{filteredRows.length}</strong> record{filteredRows.length === 1 ? '' : 's'}
        </div>
      </div>

      {/* View PO Detail Modal */}
      <Modal open={Boolean(viewPo)} onClose={() => setViewPo(null)} title={`Purchase Order — ${viewPo?.po_number || ''}`} width="max-w-2xl">
        {viewPo && (
          <div className="space-y-4">
            <TransactionContextPanel entityType="purchase-order" entityId={viewPo.po_id} currentKey="PO" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Supplier</p><p className="font-bold text-[#0F1E36] mt-0.5">{supplierNameById(viewPo.supplier_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">PO Date</p><p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewPo.po_date)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Expected</p><p className="font-semibold text-slate-700 mt-0.5">{viewPo.expected_delivery_date ? formatDate(viewPo.expected_delivery_date) : '—'}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewPo.status} /></div></div>
              {viewPo.delivery_location && (
                <div className="col-span-2 sm:col-span-4"><p className="text-[11px] font-bold uppercase text-slate-400">Delivery Location</p><p className="text-slate-700 mt-0.5">{viewPo.delivery_location}</p></div>
              )}
            </div>

            <div className="rounded-xl border border-[#DCE5E1] overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                    <th className="px-3.5 py-2.5 font-bold">Material</th>
                    <th className="px-3 py-2.5 font-bold text-right">Ordered</th>
                    <th className="px-3 py-2.5 font-bold text-right">Received</th>
                    <th className="px-3 py-2.5 font-bold text-right">Rate</th>
                    <th className="px-3 py-2.5 font-bold text-right">GST %</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {(viewPo.items_embedded || []).map((i, idx) => (
                    <tr key={idx}>
                      <td className="px-3.5 py-2.5 font-semibold text-[#0F1E36]">{i.material_name || i.material_id}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{i.ordered_qty} {i.unit}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{i.received_qty} {i.unit}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(i.unit_price)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{i.gst_rate}%</td>
                      <td className="px-3.5 py-2.5 text-right font-bold tabular-nums">{formatINR(i.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl bg-[#F4F9F6] border border-[#CFE2DA] p-4 space-y-1.5 text-[13px]">
              {viewPo.subtotal_amount > 0 && <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><span className="font-semibold tabular-nums">{formatINR(viewPo.subtotal_amount)}</span></div>}
              {viewPo.taxable_amount > 0 && <div className="flex justify-between"><span className="text-slate-600">Taxable Value</span><span className="font-semibold tabular-nums">{formatINR(viewPo.taxable_amount)}</span></div>}
              {viewPo.gst_amount > 0 && <div className="flex justify-between"><span className="text-slate-600">GST</span><span className="font-semibold tabular-nums">{formatINR(viewPo.gst_amount)}</span></div>}
              {(viewPo.freight_charges > 0 || viewPo.insurance_charges > 0 || viewPo.other_charges_amount > 0) && (
                <div className="flex justify-between"><span className="text-slate-600">Additional Charges</span><span className="font-semibold tabular-nums">{formatINR((viewPo.freight_charges || 0) + (viewPo.insurance_charges || 0) + (viewPo.other_charges_amount || 0))}</span></div>
              )}
              <div className="flex justify-between pt-2 border-t border-[#CFE2DA] text-[15px] font-extrabold text-[#17523F]">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatINR(viewPo.total_amount)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {viewPo.status === 'DRAFT' && can('purchase_orders:approve') && (
                <Button variant="accent" size="sm" onClick={() => approvePo(viewPo.po_id)}>Approve PO</Button>
              )}
              {['DRAFT', 'APPROVED'].includes(viewPo.status) && can('purchase_orders:cancel') && (
                <Button variant="dangerOutline" size="sm" onClick={() => cancelPo(viewPo.po_id)}>Cancel PO</Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => setViewPo(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* View GRN Detail Modal */}
      <Modal open={Boolean(viewGrn)} onClose={closeViewGrn} title={`GRN Details — ${viewGrn?.grn_number || ''}`} width="max-w-2xl">
        {viewGrn && (
          <div className="space-y-4">
            <TransactionContextPanel entityType="grn" entityId={viewGrn.grn_id} currentKey="GRN" />
            <div className="grid grid-cols-2 gap-4 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div className="min-w-0"><p className="text-[11px] font-bold uppercase text-slate-400">PO Reference</p><p className="font-mono font-bold text-[#174236] mt-0.5 truncate">{poNumberById(viewGrn.po_id)}</p></div>
              <div className="min-w-0"><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewGrn.status} /></div></div>
              <div className="min-w-0"><p className="text-[11px] font-bold uppercase text-slate-400">Supplier Bill #</p><p className="font-semibold text-slate-700 mt-0.5 truncate">{viewGrn.supplier_bill_number || '—'}</p></div>
              <div className="min-w-0"><p className="text-[11px] font-bold uppercase text-slate-400">Bill Amount</p><p className="font-extrabold text-[#0F1E36] mt-0.5 tabular-nums">{formatINR(viewGrn.bill_amount)}</p></div>
            </div>
            <div className="rounded-xl border border-[#DCE5E1] overflow-hidden">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                    <th className="px-4 py-2.5 font-bold">Material</th>
                    <th className="px-4 py-2.5 font-bold text-right">Received Qty</th>
                    <th className="px-4 py-2.5 font-bold">Location</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {(viewGrn.received_items_embedded || []).map((i, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-2.5 font-semibold text-[#0F1E36]">{i.material_name || i.material_id}</td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums">{i.received_qty} {i.unit || ''}</td>
                      <td className="px-4 py-2.5 text-slate-600">{locationNameById(i.location_id)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Supplier Invoice Attachment Section */}
            <div className="rounded-xl border border-[#DCE5E1] bg-[#F8FBFA] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#174236] flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5" /> Supplier Invoice Attachment
                </p>
                <input
                  ref={grnReplaceInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleReplaceGrnAtt(f);
                    e.target.value = '';
                  }}
                />
                {can('grn:create') && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={grnAttBusy}
                      onClick={() => grnReplaceInputRef.current?.click()}
                      className="inline-flex items-center gap-1 h-[28px] px-2.5 text-[11.5px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer"
                    >
                      <Replace className="w-3 h-3 text-[#2F6F5E]" />
                      {viewGrn.supplier_invoice_attachment ? 'Replace' : 'Upload Invoice'}
                    </button>
                    {viewGrn.supplier_invoice_attachment && (
                      <button
                        type="button"
                        disabled={grnAttBusy}
                        onClick={handleRemoveGrnAtt}
                        className="inline-flex items-center gap-1 h-[28px] px-2.5 text-[11.5px] font-semibold rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    )}
                  </div>
                )}
              </div>

              {grnReplaceProgress > 0 && grnReplaceProgress < 100 && (
                <div className="w-full h-1.5 bg-[#E6ECE9] rounded-full overflow-hidden">
                  <div className="h-full bg-[#174236] transition-all duration-150" style={{ width: `${grnReplaceProgress}%` }} />
                </div>
              )}

              {!viewGrn.supplier_invoice_attachment ? (
                <p className="text-[12.5px] text-slate-500 italic">No supplier invoice attached to this GRN.</p>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3 flex-wrap bg-white border border-[#DCE5E1] rounded-lg px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-bold text-[#0F1E36] truncate">{viewGrn.supplier_invoice_attachment.original_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatFileSize(viewGrn.supplier_invoice_attachment.file_size)} · Uploaded {formatDate(viewGrn.supplier_invoice_attachment.uploaded_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {grnAttPreview.url && (
                        <a
                          href={grnAttPreview.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 h-[28px] px-2.5 text-[11.5px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA]"
                        >
                          <ExternalLink className="w-3 h-3 text-[#2F6F5E]" /> Open
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownloadGrnAtt(viewGrn)}
                        className="inline-flex items-center gap-1 h-[28px] px-2.5 text-[11.5px] font-semibold rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer"
                      >
                        <Download className="w-3 h-3" /> Download
                      </button>
                    </div>
                  </div>

                  {grnAttPreview.loading && <p className="text-[12px] text-slate-500">Loading attachment preview...</p>}
                  {!grnAttPreview.loading && grnAttPreview.url && (
                    grnAttPreview.mimeType === 'application/pdf' ? (
                      <iframe
                        src={grnAttPreview.url}
                        title="Supplier Invoice PDF Preview"
                        className="w-full h-[360px] rounded-lg border border-[#DCE5E1] bg-white"
                      />
                    ) : (
                      <img
                        src={grnAttPreview.url}
                        alt={viewGrn.supplier_invoice_attachment.original_name}
                        className="max-h-[360px] w-auto mx-auto rounded-lg border border-[#DCE5E1] bg-white object-contain"
                      />
                    )
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end"><Button variant="secondary" size="sm" onClick={closeViewGrn}>Close</Button></div>
          </div>
        )}
      </Modal>

      {/* Create Purchase Order Modal */}
      <Modal
        open={poOpen}
        onClose={() => setPoOpen(false)}
        title="Create Purchase Order"
        subtitle="Create purchase order for Tenant Admin approval"
        width="max-w-3xl"
      >
        <form onSubmit={(e) => { e.preventDefault(); submitPo(false); }} className="space-y-5">
          <Field label="Select Supplier" required>
            <select
              className={selectClass}
              required
              value={poForm.supplier_id}
              onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })}
            >
              <option value="">-- Select Supplier --</option>
              {suppliers.map((s) => (
                <option key={s.supplier_id} value={s.supplier_id}>
                  {s.supplier_code ? `${s.supplier_code} — ` : ''}{s.supplier_name}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="PO Date" required>
              <input type="date" className={inputClass} required value={poForm.po_date} onChange={(e) => setPoForm({ ...poForm, po_date: e.target.value })} />
            </Field>
            <Field label="Expected Delivery Date">
              <input type="date" className={inputClass} value={poForm.expected_delivery_date} onChange={(e) => setPoForm({ ...poForm, expected_delivery_date: e.target.value })} />
            </Field>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[13px] font-semibold text-slate-700">Delivery Location</label>
              <button
                type="button"
                onClick={() => openAddLocation('PO')}
                className="inline-flex items-center gap-1 text-[12px] font-bold text-[#1E5345] hover:text-[#174236] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add New
              </button>
            </div>
            <input list="pf-po-locations" className={inputClass} placeholder="-- Select or type delivery location --" value={poForm.delivery_location} onChange={(e) => setPoForm({ ...poForm, delivery_location: e.target.value })} />
            <datalist id="pf-po-locations">
              {locations.map((loc) => (
                <option key={loc.location_id} value={loc.location_code ? `${loc.location_code} — ${loc.location_name}` : loc.location_name} />
              ))}
            </datalist>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#E6ECE9]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0F1E36]">
                Raw Material Items List ({poForm.items.length}) <span className="text-red-600">*</span>
              </p>
              <button type="button" onClick={addPoItem} className="inline-flex items-center gap-1 text-[13px] font-bold text-[#1E5345] hover:text-[#174236] cursor-pointer">
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>

            {poForm.items.map((item, idx) => (
              <div key={idx} className="rounded-xl border border-[#DCE5E1] bg-[#FAFDFB] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-slate-500">Item #{idx + 1}</span>
                  {poForm.items.length > 1 && (
                    <button type="button" onClick={() => removePoItem(idx)} className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer" title="Remove item">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <Field label="Raw Material" required>
                  <SearchableSelect
                    options={materials.map((m) => ({
                      value: m.material_id,
                      label: `${m.item_code ? `${m.item_code} — ` : ''}${m.material_name} (${m.unit})`,
                      sub: `Default: ${formatINR(m.price_per_unit || 0)}/${m.unit} · Stock: ${m.current_stock ?? 0} ${m.unit}`,
                    }))}
                    value={item.material_id}
                    onChange={(selectedId) => {
                      const mat = materials.find((m) => m.material_id === selectedId);
                      updatePoItem(idx, {
                        material_id: selectedId,
                        unit: (mat?.unit || item.unit || 'KG').toUpperCase(),
                        unit_price: Number(mat?.price_per_unit || 0) > 0 ? mat.price_per_unit : '',
                      });
                      if (idx === 0 && mat?.GST_rate !== undefined) {
                        setPoForm((prev) => ({ ...prev, gst_rate: mat.GST_rate }));
                      }
                    }}
                    placeholder="-- Select Raw Material --"
                    searchPlaceholder="Search raw material or code..."
                    required
                  />
                </Field>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Field label="Ordered Qty & Unit" required>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        required
                        placeholder="e.g. 100"
                        className="flex-1 min-w-0 px-3.5 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                        value={item.ordered_qty}
                        onChange={(e) => updatePoItem(idx, { ordered_qty: e.target.value })}
                      />
                      <select
                        className="w-[100px] shrink-0 px-2.5 py-2.5 text-[14px] font-semibold bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E] cursor-pointer"
                        value={item.unit}
                        onChange={(e) => updatePoItem(idx, { unit: e.target.value })}
                      >
                        {Array.from(new Set([...PO_UNITS, item.unit].filter(Boolean))).map((u) => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                      </select>
                    </div>
                  </Field>

                  <Field label="Rate / Unit (₹)" required>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder="0.00"
                      className={`${inputClass} font-bold text-[#174236]`}
                      value={item.unit_price}
                      onChange={(e) => updatePoItem(idx, { unit_price: e.target.value })}
                    />
                  </Field>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="GST Treatment">
              <select className={selectClass} value={poForm.gst_treatment} onChange={(e) => setPoForm({ ...poForm, gst_treatment: e.target.value })}>
                <option value="TAXABLE">Taxable (GST Applicable)</option>
                <option value="EXEMPT">Exempt / Non-GST</option>
              </select>
            </Field>
            <Field label="GST Rate (%)">
              <input type="number" step="0.01" min="0" max="100" disabled={poForm.gst_treatment === 'EXEMPT'} className={inputClass} value={poForm.gst_treatment === 'EXEMPT' ? 0 : poForm.gst_rate} onChange={(e) => setPoForm({ ...poForm, gst_rate: e.target.value })} />
            </Field>
          </div>

          <div className="rounded-xl border border-[#DCE5E1] bg-white p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0F1E36]">Charges &amp; Adjustments</p>
              <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-600 cursor-pointer">
                <input type="checkbox" className="accent-[#1E5345] w-4 h-4 rounded" checked={poForm.auto_round_off} onChange={(e) => setPoForm({ ...poForm, auto_round_off: e.target.checked })} />
                Auto round-off
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[13px] font-semibold text-slate-700">Discount</label>
                  <div className="inline-flex rounded-md border border-[#D4DFDA] overflow-hidden text-[11.5px] font-bold">
                    <button type="button" onClick={() => setPoForm({ ...poForm, discount_type: 'FIXED' })} className={`px-2 py-0.5 cursor-pointer ${poForm.discount_type === 'FIXED' ? 'bg-[#1E5345] text-white' : 'bg-white text-slate-600'}`}>₹ Fixed</button>
                    <button type="button" onClick={() => setPoForm({ ...poForm, discount_type: 'PERCENT' })} className={`px-2 py-0.5 cursor-pointer ${poForm.discount_type === 'PERCENT' ? 'bg-[#1E5345] text-white' : 'bg-white text-slate-600'}`}>% Pct</button>
                  </div>
                </div>
                <input type="number" min="0" step="0.01" className={inputClass} value={poForm.discount_value} onChange={(e) => setPoForm({ ...poForm, discount_value: e.target.value })} />
              </div>
              <Field label="Freight / Transport Charges (₹)">
                <input type="number" min="0" step="0.01" className={inputClass} value={poForm.freight_charges} onChange={(e) => setPoForm({ ...poForm, freight_charges: e.target.value })} />
              </Field>
              <Field label="Insurance Charges (₹)">
                <input type="number" min="0" step="0.01" className={inputClass} value={poForm.insurance_charges} onChange={(e) => setPoForm({ ...poForm, insurance_charges: e.target.value })} />
              </Field>
              <Field label="Other Charges (Label & ₹)">
                <div className="flex items-center gap-2">
                  <input className="flex-1 min-w-0 px-3.5 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]" placeholder="e.g. Packing / Loading" value={poForm.other_charges_label} onChange={(e) => setPoForm({ ...poForm, other_charges_label: e.target.value })} />
                  <input type="number" min="0" step="0.01" className="w-[110px] shrink-0 px-3 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]" value={poForm.other_charges_amount} onChange={(e) => setPoForm({ ...poForm, other_charges_amount: e.target.value })} />
                </div>
              </Field>
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F9F6] border border-[#CFE2DA] p-4 space-y-2 text-[13.5px]">
            <div className="flex items-center justify-between"><span className="font-semibold text-slate-600 uppercase text-[12px] tracking-wide">Total Quantity:</span><span className="font-bold text-[#0F1E36] tabular-nums">{poCalc.qtySummary}</span></div>
            <div className="flex items-center justify-between"><span className="text-slate-600">Items Subtotal:</span><span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(poCalc.itemsSubtotal)}</span></div>
            {poCalc.discountAmt > 0 && <div className="flex items-center justify-between text-red-600"><span>Discount:</span><span className="font-bold tabular-nums">−{formatINR(poCalc.discountAmt)}</span></div>}
            <div className="flex items-center justify-between"><span className="text-slate-600">Taxable Value:</span><span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(poCalc.taxableValue)}</span></div>
            <div className="flex items-center justify-between"><span className="text-slate-600">GST ({poCalc.gstRate}%):</span><span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(poCalc.gstAmt)}</span></div>
            {poCalc.extraCharges > 0 && <div className="flex items-center justify-between"><span className="text-slate-600">Additional Charges:</span><span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(poCalc.extraCharges)}</span></div>}
            {poForm.auto_round_off && poCalc.roundOff !== 0 && <div className="flex items-center justify-between text-slate-500 text-[12.5px]"><span>Round Off:</span><span className="tabular-nums">{poCalc.roundOff > 0 ? '+' : ''}{poCalc.roundOff.toFixed(2)}</span></div>}
            <div className="flex items-center justify-between pt-2.5 border-t border-[#CFE2DA]">
              <span className="text-[13px] font-extrabold uppercase tracking-wide text-[#0F1E36]">Estimated PO Grand Total:</span>
              <span className="text-[20px] font-extrabold text-[#17523F] tabular-nums">{formatINR(poCalc.grandTotal)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setPoOpen(false)}>Cancel</Button>
            <Button variant="secondary" type="submit" disabled={poSaving}>{poSaving ? 'Saving...' : 'Save as Draft'}</Button>
            {can('purchase_orders:approve') && (
              <Button variant="accent" type="button" disabled={poSaving} onClick={() => submitPo(true)}>
                <ShoppingBag className="w-4 h-4" /> Submit &amp; Approve
              </Button>
            )}
          </div>
        </form>
      </Modal>

      {/* Redesigned Create GRN Modal (matches Create Purchase Order layout) */}
      <Modal
        open={grnOpen}
        onClose={() => setGrnOpen(false)}
        title="Create Goods Receipt Note (GRN)"
        subtitle="Receive materials against an approved purchase order (triggers inbound QC)"
        width="max-w-3xl"
      >
        <form onSubmit={handleCreateGrn} className="space-y-5">
          <Field label="Approved Purchase Order" required>
            <select
              className={selectClass}
              required
              value={grnForm.po_id}
              onChange={(e) => {
                const p = approvedPos.find((x) => x.po_id === e.target.value);
                setGrnForm((prev) => ({
                  ...prev,
                  po_id: e.target.value,
                  bill_amount_override: '',
                  items: buildGrnItemsFromPo(p, prev.default_location_id || locations[0]?.location_id || ''),
                }));
              }}
            >
              <option value="">-- Select Approved PO --</option>
              {approvedPos.map((p) => (
                <option key={p.po_id} value={p.po_id}>
                  {p.po_number} — {supplierNameById(p.supplier_id)} ({p.status})
                </option>
              ))}
            </select>
          </Field>

          {selectedPo && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-[#F7FAF9] border border-[#DCE5E1] px-4 py-3 text-[12.5px]">
              <div>
                <p className="text-[10.5px] font-bold uppercase text-slate-400">Supplier</p>
                <p className="font-bold text-[#0F1E36] mt-0.5 truncate">{supplierNameById(selectedPo.supplier_id)}</p>
              </div>
              <div>
                <p className="text-[10.5px] font-bold uppercase text-slate-400">PO Date</p>
                <p className="font-semibold text-slate-700 mt-0.5">{formatDate(selectedPo.po_date)}</p>
              </div>
              <div>
                <p className="text-[10.5px] font-bold uppercase text-slate-400">PO Total</p>
                <p className="font-bold text-[#174236] mt-0.5 tabular-nums">{formatINR(selectedPo.total_amount)}</p>
              </div>
              <div>
                <p className="text-[10.5px] font-bold uppercase text-slate-400">PO Status</p>
                <div className="mt-0.5"><StatusText status={selectedPo.status} /></div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Received / GRN Date" required>
              <input type="date" className={inputClass} required value={grnForm.received_date} onChange={(e) => setGrnForm({ ...grnForm, received_date: e.target.value })} />
            </Field>
            <Field label="Supplier Bill Date" required>
              <input type="date" className={inputClass} required value={grnForm.supplier_bill_date} onChange={(e) => setGrnForm({ ...grnForm, supplier_bill_date: e.target.value })} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Supplier Bill Number" required>
              <input className={inputClass} required placeholder="e.g. INV-2026-045" value={grnForm.supplier_bill_number} onChange={(e) => setGrnForm({ ...grnForm, supplier_bill_number: e.target.value })} />
            </Field>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[13px] font-semibold text-slate-700">Default Store Location</label>
                <button
                  type="button"
                  onClick={() => openAddLocation(null)}
                  className="inline-flex items-center gap-1 text-[12px] font-bold text-[#1E5345] hover:text-[#174236] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add New
                </button>
              </div>
              <select
                className={selectClass}
                value={grnForm.default_location_id}
                onChange={(e) => {
                  const locId = e.target.value;
                  setGrnForm((prev) => ({
                    ...prev,
                    default_location_id: locId,
                    items: prev.items.map((it) => ({ ...it, location_id: it.location_id || locId })),
                  }));
                }}
              >
                <option value="">-- Select Location --</option>
                {locations.map((l) => (
                  <option key={l.location_id} value={l.location_id}>
                    {l.location_code ? `${l.location_code} — ` : ''}{l.location_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <SupplierInvoiceUploader
            file={grnFile}
            onChange={setGrnFile}
            progress={grnUploadProgress}
            disabled={grnSaving}
          />

          <div className="space-y-3 pt-2 border-t border-[#E6ECE9]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0F1E36]">
                Received Material Items List ({grnForm.items.length}) <span className="text-red-600">*</span>
              </p>
              <button
                type="button"
                onClick={addGrnItem}
                disabled={!selectedPo}
                className="inline-flex items-center gap-1 text-[13px] font-bold text-[#1E5345] hover:text-[#174236] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>

            {grnForm.items.map((item, idx) => {
              const poLine = selectedPo?.items_embedded?.find((l) => l.material_id === item.material_id);
              const pendingQty = poLine ? Number(poLine.pending_qty ?? (Number(poLine.ordered_qty || 0) - Number(poLine.received_qty || 0))) : null;
              const lineTotal = poLine && Number(item.received_qty) > 0
                ? Number(item.received_qty) * Number(poLine.unit_price || 0) * (1 + Number(poLine.gst_rate || 0) / 100)
                : 0;

              return (
                <div key={idx} className="rounded-xl border border-[#DCE5E1] bg-[#FAFDFB] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[12px] font-bold uppercase tracking-wider text-slate-500">Item #{idx + 1}</span>
                      {poLine && (
                        <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-[#EAF4EF] text-[#174236] border border-[#CFE2DA]">
                          Pending: {pendingQty} {poLine.unit} &bull; Rate: {formatINR(poLine.unit_price)}
                        </span>
                      )}
                    </div>
                    {grnForm.items.length > 1 && (
                      <button type="button" onClick={() => removeGrnItem(idx)} className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer" title="Remove item">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <Field label="Raw Material" required>
                    <select
                      className={selectClass}
                      required
                      value={item.material_id}
                      onChange={(e) => {
                        const chosen = selectedPo?.items_embedded?.find((i) => i.material_id === e.target.value);
                        const pend = chosen ? Number(chosen.pending_qty ?? (Number(chosen.ordered_qty || 0) - Number(chosen.received_qty || 0))) : '';
                        updateGrnItem(idx, {
                          material_id: e.target.value,
                          received_qty: pend > 0 ? String(pend) : '',
                        });
                      }}
                    >
                      <option value="">-- Select Material --</option>
                      {(selectedPo?.items_embedded || []).map((i) => {
                        const pend = Number(i.pending_qty ?? (Number(i.ordered_qty || 0) - Number(i.received_qty || 0)));
                        return (
                          <option key={i.material_id} value={i.material_id}>
                            {i.material_name} (Pending: {pend} {i.unit})
                          </option>
                        );
                      })}
                    </select>
                  </Field>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <Field label="Received Qty & Unit" required>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          max={pendingQty !== null && pendingQty > 0 ? pendingQty : undefined}
                          required
                          placeholder="e.g. 50"
                          className="flex-1 min-w-0 px-3.5 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                          value={item.received_qty}
                          onChange={(e) => updateGrnItem(idx, { received_qty: e.target.value })}
                        />
                        <span className="w-[88px] shrink-0 text-center py-2.5 rounded-lg bg-[#EAF4EF] border border-[#CFE2DA] text-[13px] font-bold text-[#174236]">
                          {poLine?.unit || 'UNIT'}
                        </span>
                      </div>
                    </Field>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[13px] font-semibold text-slate-700">Store Location</label>
                        <button
                          type="button"
                          onClick={() => openAddLocation(idx)}
                          className="inline-flex items-center gap-1 text-[12px] font-bold text-[#1E5345] hover:text-[#174236] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add New
                        </button>
                      </div>
                      <select
                        className={selectClass}
                        value={item.location_id}
                        onChange={(e) => updateGrnItem(idx, { location_id: e.target.value })}
                      >
                        <option value="">-- Use Default Location --</option>
                        {locations.map((l) => (
                          <option key={l.location_id} value={l.location_id}>
                            {l.location_code ? `${l.location_code} — ` : ''}{l.location_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-[13px] font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        className="accent-[#1E5345] w-4 h-4 rounded"
                        checked={item.is_roll_based}
                        onChange={(e) => updateGrnItem(idx, { is_roll_based: e.target.checked })}
                      />
                      Roll-based raw material (create roll traceability record)
                    </label>
                    {lineTotal > 0 && (
                      <span className="text-[12.5px] font-bold text-[#17523F] tabular-nums">
                        Line Total (incl. GST): {formatINR(lineTotal)}
                      </span>
                    )}
                  </div>

                  {item.is_roll_based && (
                    <Field label="Roll Number" required>
                      <input
                        className={inputClass}
                        required
                        placeholder="e.g. RL-2026-001"
                        value={item.roll_number}
                        onChange={(e) => updateGrnItem(idx, { roll_number: e.target.value })}
                      />
                    </Field>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-[#DCE5E1] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0F1E36]">Supplier Bill Verification</p>
              {grnForm.bill_amount_override !== '' && (
                <button
                  type="button"
                  onClick={() => setGrnForm({ ...grnForm, bill_amount_override: '' })}
                  className="text-[12px] font-semibold text-[#1E5345] hover:underline cursor-pointer"
                >
                  Reset to auto-calculated
                </button>
              )}
            </div>
            <Field label="Final Supplier Bill Amount (₹)" required hint="Defaults to the calculated total of received items incl. GST; override if vendor invoice differs.">
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder={grnCalc.calculatedTotal.toFixed(2)}
                className={`${inputClass} font-bold text-[#174236]`}
                value={grnForm.bill_amount_override !== '' ? grnForm.bill_amount_override : grnCalc.calculatedTotal.toFixed(2)}
                onChange={(e) => setGrnForm({ ...grnForm, bill_amount_override: e.target.value })}
              />
            </Field>
          </div>

          <div className="rounded-xl bg-[#F4F9F6] border border-[#CFE2DA] p-4 space-y-2 text-[13.5px]">
            <div className="flex items-center justify-between"><span className="font-semibold text-slate-600 uppercase text-[12px] tracking-wide">Total Received Quantity:</span><span className="font-bold text-[#0F1E36] tabular-nums">{grnCalc.qtySummary}</span></div>
            <div className="flex items-center justify-between"><span className="text-slate-600">Items Subtotal:</span><span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(grnCalc.itemsSubtotal)}</span></div>
            <div className="flex items-center justify-between"><span className="text-slate-600">Estimated GST:</span><span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(grnCalc.gstAmt)}</span></div>
            <div className="flex items-center justify-between pt-2.5 border-t border-[#CFE2DA]">
              <span className="text-[13px] font-extrabold uppercase tracking-wide text-[#0F1E36]">Final GRN Bill Total:</span>
              <span className="text-[20px] font-extrabold text-[#17523F] tabular-nums">{formatINR(grnCalc.finalBillAmount)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setGrnOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" disabled={grnSaving}>
              <PackageCheck className="w-4 h-4" /> {grnSaving ? 'Creating...' : 'Create GRN'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Supplier Ledger & Payment Breakdown Modal */}
      <Modal
        open={Boolean(viewSupHistory)}
        onClose={() => setViewSupHistory(null)}
        title={`Supplier Ledger — ${viewSupHistory?.supplier?.supplier_name || ''}`}
        subtitle={viewSupHistory?.supplier?.supplier_code ? `Code: ${viewSupHistory.supplier.supplier_code}` : 'Complete breakdown of bills, adjustments, returns, and payments'}
        width="max-w-3xl"
      >
        {viewSupHistory && (() => {
          const bal = viewSupHistory.balance || {};
          const grnsList = viewSupHistory.grns || [];
          const payList = viewSupHistory.payments || [];
          const adjList = bal.adjustments || [];
          const retList = viewSupHistory.returns || [];
          const netAdj = Number(bal.total_credit_adjustments || 0) - Number(bal.total_debit_adjustments || 0);
          const grnNum = (id) => grnsList.find((g) => g.grn_id === id)?.grn_number || allGrns.find((g) => g.grn_id === id)?.grn_number || id;

          return (
            <div className="space-y-4">
              {viewSupLoading && <p className="text-[13px] text-slate-500">Loading ledger history...</p>}

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-[#F4F9F6] border border-[#CFE2DA] rounded-xl p-3.5 text-[12.5px]">
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Total Billed</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{formatINR(bal.total_billed || 0)}</p></div>
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Adjustments</p><p className={`font-bold mt-0.5 tabular-nums ${netAdj > 0 ? 'text-amber-700' : netAdj < 0 ? 'text-[#17523F]' : 'text-slate-600'}`}>{netAdj > 0 ? '+' : ''}{formatINR(netAdj)}</p></div>
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Returns</p><p className="font-semibold text-slate-700 mt-0.5 tabular-nums">{formatINR(bal.total_purchase_returns || 0)}</p></div>
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Total Paid</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{formatINR(bal.total_paid || 0)}</p></div>
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Outstanding</p><p className="font-extrabold text-amber-700 mt-0.5 tabular-nums">{formatINR(bal.outstanding_balance || 0)}</p></div>
              </div>

              {/* GRN Bills */}
              <div className="space-y-1.5">
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">GRN Bills ({grnsList.length})</p>
                <div className="rounded-xl border border-[#DCE5E1] overflow-x-auto no-scrollbar">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                        <th className="px-3.5 py-2 font-bold">GRN #</th>
                        <th className="px-3 py-2 font-bold">Date</th>
                        <th className="px-3 py-2 font-bold">Bill #</th>
                        <th className="px-3 py-2 font-bold text-right">Amount</th>
                        <th className="px-3.5 py-2 font-bold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {grnsList.length === 0 ? (
                        <tr><td colSpan={5} className="px-3.5 py-4 text-center text-slate-400">No GRN bills recorded.</td></tr>
                      ) : grnsList.map((g) => (
                        <tr key={g.grn_id}>
                          <td className="px-3.5 py-2 font-mono font-bold text-[#174236]">{g.grn_number}</td>
                          <td className="px-3 py-2 text-slate-600">{formatDate(g.received_date)}</td>
                          <td className="px-3 py-2 text-slate-700">{g.supplier_bill_number || '—'}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{formatINR(g.bill_amount)}</td>
                          <td className="px-3.5 py-2"><StatusText status={g.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Financial Adjustments */}
              {adjList.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Financial Adjustments ({adjList.length})</p>
                  <div className="rounded-xl border border-[#DCE5E1] overflow-x-auto no-scrollbar">
                    <table className="w-full text-left border-collapse text-[12.5px]">
                      <thead>
                        <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                          <th className="px-3.5 py-2 font-bold">Adj #</th>
                          <th className="px-3 py-2 font-bold">Type</th>
                          <th className="px-3 py-2 font-bold">Reason</th>
                          <th className="px-3.5 py-2 font-bold text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF2F0]">
                        {adjList.map((a, idx) => (
                          <tr key={idx}>
                            <td className="px-3.5 py-2 font-mono font-semibold text-[#174236]">{a.adjustment_number}</td>
                            <td className="px-3 py-2 text-slate-600">{a.adjustment_type}</td>
                            <td className="px-3 py-2 text-[#0F1E36] font-medium">{a.reason || '—'}</td>
                            <td className={`px-3.5 py-2 text-right font-bold tabular-nums ${a.adjustment_type === 'SUPPLIER_CREDIT' ? 'text-amber-700' : 'text-[#17523F]'}`}>
                              {a.adjustment_type === 'SUPPLIER_CREDIT' ? '+' : '−'}{formatINR(a.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Payments Made */}
              <div className="space-y-1.5">
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Payments Made ({payList.length})</p>
                <div className="rounded-xl border border-[#DCE5E1] overflow-x-auto no-scrollbar">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                        <th className="px-3.5 py-2 font-bold">Date</th>
                        <th className="px-3 py-2 font-bold">Mode</th>
                        <th className="px-3 py-2 font-bold">Paid Against / Breakdown</th>
                        <th className="px-3 py-2 font-bold text-right">Amount Paid</th>
                        <th className="px-3.5 py-2 font-bold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {payList.length === 0 ? (
                        <tr><td colSpan={5} className="px-3.5 py-4 text-center text-slate-400">No payments recorded yet.</td></tr>
                      ) : payList.map((p) => (
                        <tr key={p.payment_id}>
                          <td className="px-3.5 py-2 text-slate-600 whitespace-nowrap">{formatDate(p.payment_date)}</td>
                          <td className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">{p.payment_mode}</td>
                          <td className="px-3 py-2 text-slate-700">
                            {(p.allocations_embedded || []).length > 0
                              ? (p.allocations_embedded || []).map((al, i) => (
                                  <div key={i} className="leading-snug">
                                    <span className="font-mono font-semibold text-[#174236]">{grnNum(al.document_id)}</span>
                                    <span className="text-slate-500 ml-1 tabular-nums">({formatINR(al.allocated_amount)})</span>
                                  </div>
                                ))
                              : <span className="text-slate-500">On Account / Unallocated</span>}
                          </td>
                          <td className="px-3 py-2 text-right font-extrabold text-[#17523F] tabular-nums whitespace-nowrap">{formatINR(p.amount)}</td>
                          <td className="px-3.5 py-2"><StatusText status={p.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Purchase Returns */}
              {retList.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Purchase Returns ({retList.length})</p>
                  <div className="rounded-xl border border-[#DCE5E1] overflow-x-auto no-scrollbar">
                    <table className="w-full text-left border-collapse text-[12.5px]">
                      <thead>
                        <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                          <th className="px-3.5 py-2 font-bold">Return #</th>
                          <th className="px-3 py-2 font-bold">Date</th>
                          <th className="px-3 py-2 font-bold">Reason</th>
                          <th className="px-3 py-2 font-bold text-right">Amount</th>
                          <th className="px-3.5 py-2 font-bold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF2F0]">
                        {retList.map((ret) => (
                          <tr key={ret.return_id}>
                            <td className="px-3.5 py-2 font-mono font-semibold text-[#174236]">{ret.return_number}</td>
                            <td className="px-3 py-2 text-slate-600">{formatDate(ret.return_date)}</td>
                            <td className="px-3 py-2 text-slate-700">{ret.reason || '—'}</td>
                            <td className="px-3 py-2 text-right font-bold tabular-nums">{formatINR(ret.total_amount)}</td>
                            <td className="px-3.5 py-2"><StatusText status={ret.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E6ECE9]">
                {can('payments:create') && (
                  <Button variant="accent" size="sm" onClick={() => { const s = viewSupHistory.supplier; setViewSupHistory(null); openPaymentModal(s); }}>
                    Record Payment
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => setViewSupHistory(null)}>Close</Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Redesigned Record Supplier Payment Modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Record Supplier Payment" width="max-w-lg">
        <form onSubmit={handleSupplierPayment} className="space-y-4">
          <Field label="Supplier" required>
            <select className={selectClass} required value={payForm.supplier_id} onChange={(e) => setPayForm({ ...payForm, supplier_id: e.target.value })}>
              <option value="">-- Select Supplier --</option>
              {suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_code ? `${s.supplier_code} — ` : ''}{s.supplier_name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Payment Amount (₹)"
              required
              hint={(() => {
                const sb = supplierBalances.find((s) => s.supplier_id === payForm.supplier_id);
                const out = Number(sb?.outstanding_balance || 0);
                return out > 0 ? `Max outstanding: ${formatINR(out)}` : undefined;
              })()}
            >
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={(() => {
                  const sb = supplierBalances.find((s) => s.supplier_id === payForm.supplier_id);
                  const out = Number(sb?.outstanding_balance || 0);
                  return out > 0 ? out : undefined;
                })()}
                required
                className={`${inputClass} font-bold text-[#174236]`}
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
              />
            </Field>
            <Field label="Payment Mode">
              <select className={selectClass} value={payForm.payment_mode} onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CARD">Card</option>
                <option value="OTHER">Other</option>
              </select>
            </Field>
          </div>
          <Field label="Allocate to GRN (optional)">
            <select className={selectClass} value={payForm.grn_id} onChange={(e) => setPayForm({ ...payForm, grn_id: e.target.value })}>
              <option value="">-- Unallocated / On Account --</option>
              {allGrns.map((g) => (
                <option key={g.grn_id} value={g.grn_id}>
                  {g.grn_number} — Bill: {g.supplier_bill_number} ({formatINR(g.bill_amount)})
                </option>
              ))}
            </select>
          </Field>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" disabled={paySaving}>{paySaving ? 'Saving...' : 'Save Payment'}</Button>
          </div>
        </form>
      </Modal>
      {/* Quick Add Store Location Modal */}
      <Modal
        open={locModalOpen}
        onClose={() => setLocModalOpen(false)}
        title="Add New Store Location"
        subtitle="Creates a branch-scoped stock location and selects it immediately"
        width="max-w-md"
      >
        <form onSubmit={handleAddLocation} className="space-y-4">
          <Field label="Location Name" required>
            <input
              className={inputClass}
              required
              autoFocus
              placeholder="e.g. Raw Material Godown B"
              value={newLoc.location_name}
              onChange={(e) => setNewLoc({ ...newLoc, location_name: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Location Code" hint="Auto-generated if blank">
              <input
                className={`${inputClass} uppercase font-mono`}
                placeholder="e.g. RM_GODOWN_B"
                value={newLoc.location_code}
                onChange={(e) => setNewLoc({ ...newLoc, location_code: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="Location Type">
              <select
                className={selectClass}
                value={newLoc.location_type}
                onChange={(e) => setNewLoc({ ...newLoc, location_type: e.target.value })}
              >
                <option value="RAW_MATERIAL_STORE">Raw Material Store</option>
                <option value="WIP">Work in Process (WIP)</option>
                <option value="FINISHED_GOODS_STORE">Finished Goods Store</option>
                <option value="QUARANTINE">Quarantine</option>
                <option value="SCRAP">Scrap</option>
                <option value="OTHER">Other</option>
              </select>
            </Field>
          </div>
          <Field label="Description (optional)">
            <input
              className={inputClass}
              placeholder="e.g. Rack 4, Ground Floor"
              value={newLoc.description}
              onChange={(e) => setNewLoc({ ...newLoc, description: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setLocModalOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" disabled={locSaving}>
              <Plus className="w-4 h-4" /> {locSaving ? 'Adding...' : 'Add Location'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
