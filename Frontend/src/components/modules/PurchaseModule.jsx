/**
 * @file Module 3: Purchase — PO create/approve/cancel, GRN receipt (with rolls),
 * and Supplier Outstanding + Supplier Payments.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Trash2, ShoppingBag } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

const PO_UNITS = ['KG', 'ROLL', 'SHEET', 'PACK', 'BOX', 'PCS', 'LTR'];

const todayStr = () => new Date().toISOString().slice(0, 10);
const plusDaysStr = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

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

  const handleCreatePo = (e) => {
    e.preventDefault();
    submitPo(false);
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
      {
        key: 'supplier_id',
        label: 'Supplier',
        render: (r) => suppliers.find((s) => s.supplier_id === r.supplier_id)?.supplier_name || r.supplier_id,
      },
      { key: 'total_amount', label: 'Amount', render: (r) => formatINR(r.total_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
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
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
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
              <Button variant="accent" size="sm" onClick={openCreatePo}><Plus className="w-3.5 h-3.5" /> New PO</Button>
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

      <Modal
        open={poOpen}
        onClose={() => setPoOpen(false)}
        title="Create Purchase Order"
        subtitle="Create purchase order for Tenant Admin approval"
        width="max-w-3xl"
      >
        <form onSubmit={handleCreatePo} className="space-y-5">
          {/* Supplier */}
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

          {/* Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="PO Date" required>
              <input
                type="date"
                className={inputClass}
                required
                value={poForm.po_date}
                onChange={(e) => setPoForm({ ...poForm, po_date: e.target.value })}
              />
            </Field>
            <Field label="Expected Delivery Date">
              <input
                type="date"
                className={inputClass}
                value={poForm.expected_delivery_date}
                onChange={(e) => setPoForm({ ...poForm, expected_delivery_date: e.target.value })}
              />
            </Field>
          </div>

          {/* Delivery Location */}
          <Field label="Delivery Location">
            <input
              list="pf-po-locations"
              className={inputClass}
              placeholder="-- Select or type delivery location --"
              value={poForm.delivery_location}
              onChange={(e) => setPoForm({ ...poForm, delivery_location: e.target.value })}
            />
            <datalist id="pf-po-locations">
              {locations.map((loc) => (
                <option
                  key={loc.location_id}
                  value={loc.location_code ? `${loc.location_code} — ${loc.location_name}` : loc.location_name}
                />
              ))}
            </datalist>
          </Field>

          {/* Raw Material Items List */}
          <div className="space-y-3 pt-2 border-t border-[#E6ECE9]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0F1E36]">
                Raw Material Items List ({poForm.items.length}) <span className="text-red-600">*</span>
              </p>
              <button
                type="button"
                onClick={addPoItem}
                className="inline-flex items-center gap-1 text-[13px] font-bold text-[#1E5345] hover:text-[#174236] cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>

            {poForm.items.map((item, idx) => (
              <div key={idx} className="rounded-xl border border-[#DCE5E1] bg-[#FAFDFB] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-slate-500">
                    Item #{idx + 1}
                  </span>
                  {poForm.items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePoItem(idx)}
                      className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Remove item"
                    >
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
                      const mat = materials.find((m) => m.material_id === e.target.value);
                      updatePoItem(idx, {
                        material_id: e.target.value,
                        unit: (mat?.unit || item.unit || 'KG').toUpperCase(),
                        unit_price: mat?.price_per_unit ?? item.unit_price,
                      });
                      if (idx === 0 && mat?.GST_rate !== undefined) {
                        setPoForm((prev) => ({ ...prev, gst_rate: mat.GST_rate }));
                      }
                    }}
                  >
                    <option value="">-- Select Raw Material --</option>
                    {materials.map((m) => (
                      <option key={m.material_id} value={m.material_id}>
                        {m.item_code ? `${m.item_code} — ` : ''}{m.material_name} ({m.unit})
                      </option>
                    ))}
                  </select>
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

          {/* GST Treatment & Rate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="GST Treatment">
              <select
                className={selectClass}
                value={poForm.gst_treatment}
                onChange={(e) => setPoForm({ ...poForm, gst_treatment: e.target.value })}
              >
                <option value="TAXABLE">Taxable (GST Applicable)</option>
                <option value="EXEMPT">Exempt / Non-GST</option>
              </select>
            </Field>
            <Field label="GST Rate (%)">
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                disabled={poForm.gst_treatment === 'EXEMPT'}
                className={inputClass}
                value={poForm.gst_treatment === 'EXEMPT' ? 0 : poForm.gst_rate}
                onChange={(e) => setPoForm({ ...poForm, gst_rate: e.target.value })}
              />
            </Field>
          </div>

          {/* Charges & Adjustments */}
          <div className="rounded-xl border border-[#DCE5E1] bg-white p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0F1E36]">
                Charges &amp; Adjustments
              </p>
              <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-[#1E5345] w-4 h-4 rounded"
                  checked={poForm.auto_round_off}
                  onChange={(e) => setPoForm({ ...poForm, auto_round_off: e.target.checked })}
                />
                Auto round-off
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[13px] font-semibold text-slate-700">Discount</label>
                  <div className="inline-flex rounded-md border border-[#D4DFDA] overflow-hidden text-[11.5px] font-bold">
                    <button
                      type="button"
                      onClick={() => setPoForm({ ...poForm, discount_type: 'FIXED' })}
                      className={`px-2 py-0.5 cursor-pointer ${poForm.discount_type === 'FIXED' ? 'bg-[#1E5345] text-white' : 'bg-white text-slate-600'}`}
                    >
                      ₹ Fixed
                    </button>
                    <button
                      type="button"
                      onClick={() => setPoForm({ ...poForm, discount_type: 'PERCENT' })}
                      className={`px-2 py-0.5 cursor-pointer ${poForm.discount_type === 'PERCENT' ? 'bg-[#1E5345] text-white' : 'bg-white text-slate-600'}`}
                    >
                      % Pct
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={inputClass}
                  value={poForm.discount_value}
                  onChange={(e) => setPoForm({ ...poForm, discount_value: e.target.value })}
                />
              </div>

              <Field label="Freight / Transport Charges (₹)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={inputClass}
                  value={poForm.freight_charges}
                  onChange={(e) => setPoForm({ ...poForm, freight_charges: e.target.value })}
                />
              </Field>

              <Field label="Insurance Charges (₹)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={inputClass}
                  value={poForm.insurance_charges}
                  onChange={(e) => setPoForm({ ...poForm, insurance_charges: e.target.value })}
                />
              </Field>

              <Field label="Other Charges (Label & ₹)">
                <div className="flex items-center gap-2">
                  <input
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                    placeholder="e.g. Packing / Loading"
                    value={poForm.other_charges_label}
                    onChange={(e) => setPoForm({ ...poForm, other_charges_label: e.target.value })}
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-[110px] shrink-0 px-3 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                    value={poForm.other_charges_amount}
                    onChange={(e) => setPoForm({ ...poForm, other_charges_amount: e.target.value })}
                  />
                </div>
              </Field>
            </div>
          </div>

          {/* Live Totals Summary */}
          <div className="rounded-xl bg-[#F4F9F6] border border-[#CFE2DA] p-4 space-y-2 text-[13.5px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-600 uppercase text-[12px] tracking-wide">Total Quantity:</span>
              <span className="font-bold text-[#0F1E36] tabular-nums">{poCalc.qtySummary}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Items Subtotal:</span>
              <span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(poCalc.itemsSubtotal)}</span>
            </div>
            {poCalc.discountAmt > 0 && (
              <div className="flex items-center justify-between text-red-600">
                <span>Discount:</span>
                <span className="font-bold tabular-nums">−{formatINR(poCalc.discountAmt)}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Taxable Value:</span>
              <span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(poCalc.taxableValue)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">GST ({poCalc.gstRate}%):</span>
              <span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(poCalc.gstAmt)}</span>
            </div>
            {poCalc.extraCharges > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Additional Charges:</span>
                <span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(poCalc.extraCharges)}</span>
              </div>
            )}
            {poForm.auto_round_off && poCalc.roundOff !== 0 && (
              <div className="flex items-center justify-between text-slate-500 text-[12.5px]">
                <span>Round Off:</span>
                <span className="tabular-nums">{poCalc.roundOff > 0 ? '+' : ''}{poCalc.roundOff.toFixed(2)}</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-2.5 border-t border-[#CFE2DA]">
              <span className="text-[13px] font-extrabold uppercase tracking-wide text-[#0F1E36]">
                Estimated PO Grand Total:
              </span>
              <span className="text-[20px] font-extrabold text-[#17523F] tabular-nums">
                {formatINR(poCalc.grandTotal)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setPoOpen(false)}>
              Cancel
            </Button>
            <Button variant="secondary" type="submit" disabled={poSaving}>
              {poSaving ? 'Saving...' : 'Save as Draft'}
            </Button>
            {can('purchase_orders:approve') && (
              <Button variant="accent" type="button" disabled={poSaving} onClick={() => submitPo(true)}>
                <ShoppingBag className="w-4 h-4" /> Submit &amp; Approve
              </Button>
            )}
          </div>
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
