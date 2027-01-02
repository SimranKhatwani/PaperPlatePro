/**
 * @file Module 8: Delivery & Dispatch — Create vehicle dispatches, delivery records, and status updates.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Pencil, Plus, RefreshCw, Truck } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, sanitizePhone, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { SearchableSelect } from '../ui/SearchableSelect.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { TransactionContextPanel } from '../ui/TransactionContextPanel.jsx';
import { formatDate } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

const todayStr = () => new Date().toISOString().slice(0, 10);

export function DispatchModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('dispatches');
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [salesOrders, setSalesOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [packagingList, setPackagingList] = useState([]);
  const [productions, setProductions] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [dspOpen, setDspOpen] = useState(false);
  const [dspForm, setDspForm] = useState({
    customer_id: '',
    ref_value: '',
    transporter_name: '',
    vehicle_number: '',
    driver_name: '',
    driver_phone: '',
    dispatch_date: todayStr(),
    location_id: '',
    load_qty: '',
    bales_count: '',
    qty_per_bale: 10,
  });

  const [delOpen, setDelOpen] = useState(false);
  const [delForm, setDelForm] = useState({ dispatch_id: '', delivery_address: '', receiver_name: '', receiver_phone: '', delivery_status: 'PENDING', delivered_qty: '' });

  const [viewDsp, setViewDsp] = useState(null);
  const [viewDel, setViewDel] = useState(null);
  const [editDel, setEditDel] = useState(null);
  const [editDelStatus, setEditDelStatus] = useState('PENDING');
  const [editDelQty, setEditDelQty] = useState('');

  const loadRefs = useCallback(async () => {
    try {
      const branchParams = { branch_id: activeBranchId || undefined, limit: 100 };
      const [cRes, iRes, soRes, dRes, lRes, fgRes, pkgRes, prdRes, woRes] = await Promise.all([
        api.get('/customers', { params: { limit: 100 } }),
        api.get('/sales-invoices', { params: branchParams }),
        api.get('/sales-orders', { params: branchParams }).catch(() => null),
        api.get('/dispatches', { params: branchParams }),
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }).catch(() => null),
        api.get('/finished-goods', { params: { limit: 100 } }).catch(() => null),
        api.get('/packaging', { params: branchParams }).catch(() => null),
        api.get('/production-entries', { params: branchParams }).catch(() => null),
        api.get('/work-orders', { params: branchParams }).catch(() => null),
      ]);
      setCustomers(extractItems(cRes));
      setInvoices(extractItems(iRes));
      setSalesOrders(soRes ? extractItems(soRes) : []);
      setDispatches(extractItems(dRes));
      setLocations(lRes ? extractItems(lRes) : []);
      setProducts(fgRes ? extractItems(fgRes) : []);
      setPackagingList(pkgRes ? extractItems(pkgRes) : []);
      setProductions(prdRes ? extractItems(prdRes) : []);
      setWorkOrders(woRes ? extractItems(woRes) : []);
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

  const dispatchedInvoiceIds = useMemo(() => {
    const s = new Set();
    for (const d of dispatches) {
      if (d.status === 'CANCELLED') continue;
      for (const ref of d.invoice_references_embedded || []) {
        if (ref.invoice_id) s.add(ref.invoice_id);
      }
    }
    return s;
  }, [dispatches]);

  const invoicedSoIds = useMemo(() => {
    const s = new Set();
    for (const inv of invoices) {
      if (inv.status === 'CANCELLED') continue;
      if (inv.sales_order_id) s.add(inv.sales_order_id);
    }
    return s;
  }, [invoices]);

  const resolvePackSize = useCallback(
    (productId, salesOrderId) => {
      const so = salesOrderId ? salesOrders.find((s) => s.sales_order_id === salesOrderId) : null;
      const soLine = so?.items_embedded?.find((l) => l.product_id === productId) || so?.items_embedded?.[0] || null;
      const fg = products.find((p) => p.product_id === (productId || soLine?.product_id));
      const ppp = Number(fg?.pieces_per_pack || soLine?.pieces_per_pack || 1) || 1;
      return ppp > 1 ? ppp : 1;
    },
    [products, salesOrders]
  );

  // Resolve actual Packaging summary (packed qty, location, pack count) linked to a Sales Order
  const resolvePackagingForSo = useCallback(
    (salesOrderId, fallbackQty, packSize) => {
      if (!salesOrderId) {
        return { packedQty: fallbackQty, locationId: '', packsCount: fallbackQty ? Math.ceil(fallbackQty / packSize) : 0, hasPackaging: false };
      }
      const woIds = new Set(workOrders.filter((w) => w.sales_order_id === salesOrderId).map((w) => w.work_order_id));
      const prodIds = new Set(productions.filter((p) => woIds.has(p.work_order_id)).map((p) => p.production_id));
      const linkedPkgs = packagingList.filter((pk) => prodIds.has(pk.production_id) && pk.status !== 'CANCELLED');
      if (linkedPkgs.length === 0) {
        return { packedQty: fallbackQty, locationId: '', packsCount: fallbackQty ? Math.ceil(fallbackQty / packSize) : 0, hasPackaging: false };
      }
      const totalPacked = Number(linkedPkgs.reduce((s, pk) => s + Number(pk.packed_qty || 0), 0).toFixed(3));
      const locationId = linkedPkgs[0]?.location_id || '';
      const packsCount = packSize > 1 ? Math.ceil(totalPacked / packSize) : totalPacked;
      return { packedQty: totalPacked, locationId, packsCount, hasPackaging: true };
    },
    [workOrders, productions, packagingList]
  );

  // Only POSTED invoices are eligible for dispatch; if linked to a Sales Order, that order must be FINISHED (or PARTIALLY_DELIVERED).
  // Orders still in DRAFT / CONFIRMED / IN_PRODUCTION or not yet converted to an invoice cannot be dispatched.
  const isInvoiceDispatchEligible = useCallback(
    (inv) => {
      if (!inv || inv.status !== 'POSTED') return false;
      if (inv.sales_order_id) {
        const so = salesOrders.find((s) => s.sales_order_id === inv.sales_order_id);
        if (so && !['FINISHED', 'PARTIALLY_DELIVERED'].includes(so.status)) return false;
      }
      return true;
    },
    [salesOrders]
  );

  const dispatchRefOptions = useMemo(() => {
    const opts = [];
    for (const inv of invoices) {
      if (!isInvoiceDispatchEligible(inv) || dispatchedInvoiceIds.has(inv.invoice_id)) continue;
      const cust = customers.find((c) => c.customer_id === inv.customer_id);
      const firstItem = (inv.items_embedded || [])[0] || null;
      const invQty = (inv.items_embedded || []).reduce((sum, i) => sum + Number(i.quantity || 0), 0);
      const packSize = resolvePackSize(firstItem?.product_id, inv.sales_order_id);
      const pkg = resolvePackagingForSo(inv.sales_order_id, invQty, packSize);
      opts.push({
        value: `INV::${inv.invoice_id}`,
        label: `${inv.invoice_number} — ${cust?.customer_name || inv.customer_id}`,
        sub: `Invoice · Qty: ${pkg.packedQty || invQty || '—'}${pkg.hasPackaging ? ` (Packed: ${pkg.packsCount})` : ''} · ${inv.status}`,
        customer_id: inv.customer_id,
        invoice_id: inv.invoice_id,
        qty: pkg.packedQty || invQty,
        pack_size: packSize,
        packs_count: pkg.packsCount,
        location_id: pkg.locationId,
      });
    }
    return opts;
  }, [invoices, customers, dispatchedInvoiceIds, isInvoiceDispatchEligible, resolvePackSize, resolvePackagingForSo]);

  const totalDispatchRefs = useMemo(
    () => invoices.filter((i) => isInvoiceDispatchEligible(i)).length,
    [invoices, isInvoiceDispatchEligible]
  );

  const openNewDispatch = () => {
    const firstOpt = dispatchRefOptions[0] || null;
    const defaultQty = firstOpt?.qty || '';
    const packSize = Number(firstOpt?.pack_size || 1) || 1;
    setDspForm({
      customer_id: firstOpt?.customer_id || customers[0]?.customer_id || '',
      ref_value: firstOpt?.value || '',
      transporter_name: '',
      vehicle_number: '',
      driver_name: '',
      driver_phone: '',
      dispatch_date: todayStr(),
      location_id: firstOpt?.location_id || locations[0]?.location_id || '',
      load_qty: defaultQty !== '' ? String(defaultQty) : '',
      bales_count: firstOpt?.packs_count ? String(firstOpt.packs_count) : (defaultQty ? String(Math.ceil(Number(defaultQty) / packSize)) : ''),
      qty_per_bale: packSize,
    });
    setDspOpen(true);
  };

  const handleDispatchRefChange = (val) => {
    const match = dispatchRefOptions.find((o) => o.value === val);
    const qty = match?.qty || '';
    const packSize = Number(match?.pack_size || 1) || 1;
    setDspForm((prev) => ({
      ...prev,
      ref_value: val,
      customer_id: match?.customer_id || prev.customer_id,
      location_id: match?.location_id || prev.location_id,
      load_qty: qty !== '' ? String(qty) : prev.load_qty,
      qty_per_bale: packSize,
      bales_count: match?.packs_count ? String(match.packs_count) : (qty ? String(Math.ceil(Number(qty) / packSize)) : prev.bales_count),
    }));
  };

  const handleLoadQtyChange = (val) => {
    const q = Number(val);
    const perBale = Number(dspForm.qty_per_bale) || 1;
    setDspForm((prev) => ({
      ...prev,
      load_qty: val,
      bales_count: val && Number.isFinite(q) && q > 0 ? String(Math.ceil(q / perBale)) : '',
    }));
  };

  const handleBalesChange = (val) => {
    const b = Number(val);
    const perBale = Number(dspForm.qty_per_bale) || 1;
    setDspForm((prev) => ({
      ...prev,
      bales_count: val,
      load_qty: val && Number.isFinite(b) && b > 0 ? String(Number((b * perBale).toFixed(3))) : '',
    }));
  };

  const createDispatch = async (e) => {
    e.preventDefault();
    const match = dispatchRefOptions.find((o) => o.value === dspForm.ref_value);
    const resolvedCustomerId = match?.customer_id || dspForm.customer_id;
    if (!resolvedCustomerId) {
      toast('Please select an Order / Invoice reference.', 'error');
      return;
    }
    try {
      await api.post('/dispatches', {
        branch_id: activeBranchId,
        customer_id: resolvedCustomerId,
        vehicle_number: dspForm.vehicle_number.trim().toUpperCase(),
        driver_name: dspForm.driver_name.trim(),
        driver_phone: dspForm.driver_phone,
        dispatch_date: dspForm.dispatch_date || undefined,
        invoice_references_embedded: match?.invoice_id ? [{ invoice_id: match.invoice_id }] : [],
      });
      toast('Vehicle dispatch & gate pass created.');
      setDspOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const dispatchMaxQty = useCallback(
    (dispatchId) => {
      const dsp = dispatches.find((d) => d.dispatch_id === dispatchId);
      if (!dsp) return null;
      const invIds = (dsp.invoice_references_embedded || []).map((r) => r.invoice_id).filter(Boolean);
      const total = invoices
        .filter((i) => invIds.includes(i.invoice_id))
        .reduce((sum, i) => sum + (i.items_embedded || []).reduce((s, it) => s + Number(it.quantity || 0), 0), 0);
      return total > 0 ? total : null;
    },
    [dispatches, invoices]
  );

  const createDelivery = async (e) => {
    e.preventDefault();
    const isPartial = delForm.delivery_status === 'PARTIALLY_DELIVERED';
    const qtyVal = isPartial ? Number(delForm.delivered_qty) : null;
    if (isPartial && (!Number.isFinite(qtyVal) || qtyVal <= 0)) {
      toast('Please enter a valid delivered quantity greater than 0.', 'error');
      return;
    }
    const maxQty = dispatchMaxQty(delForm.dispatch_id);
    if (isPartial && maxQty && qtyVal >= maxQty) {
      toast(`For partially delivered, quantity must be less than ${maxQty}. Select DELIVERED for the full quantity.`, 'error');
      return;
    }
    try {
      await api.post('/deliveries', {
        branch_id: activeBranchId,
        dispatch_id: delForm.dispatch_id,
        delivery_address: delForm.delivery_address,
        receiver_name: delForm.receiver_name,
        receiver_phone: delForm.receiver_phone,
        delivery_status: delForm.delivery_status,
        delivered_qty: isPartial ? qtyVal : null,
      });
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
    const isPartial = editDelStatus === 'PARTIALLY_DELIVERED';
    const qtyVal = isPartial ? Number(editDelQty) : null;
    if (isPartial && (!Number.isFinite(qtyVal) || qtyVal <= 0)) {
      toast('Please enter a valid delivered quantity greater than 0.', 'error');
      return;
    }
    const maxQty = dispatchMaxQty(editDel.dispatch_id);
    if (isPartial && maxQty && qtyVal >= maxQty) {
      toast(`For partially delivered, quantity must be less than ${maxQty}. Select DELIVERED for the full quantity.`, 'error');
      return;
    }
    try {
      await api.patch(`/deliveries/${editDel.delivery_id}/status`, {
        delivery_status: editDelStatus,
        delivered_qty: isPartial ? qtyVal : null,
      });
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
      {
        key: 'invoices',
        label: 'Invoice #',
        render: (r) => {
          const refs = r.invoice_references_embedded || [];
          if (refs.length === 0) return <span className="text-slate-400">—</span>;
          return (
            <span className="font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap">
              {refs.map((i) => shortId(i.invoice_id, i.invoice_number)).join(', ')}
            </span>
          );
        },
      },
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
                onClick={() => { setEditDel(r); setEditDelStatus(r.delivery_status || 'PENDING'); setEditDelQty(r.delivered_qty != null ? String(r.delivered_qty) : ''); }}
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
            {tab === 'dispatches' && can('dispatch:create') && <Button variant="primary" size="sm" onClick={openNewDispatch}><Plus className="w-3.5 h-3.5" /> New Dispatch</Button>}
            {tab === 'deliveries' && can('delivery:create') && <Button variant="primary" size="sm" onClick={() => {
              const firstDsp = dispatches[0] || null;
              const cust = firstDsp ? customers.find((c) => c.customer_id === firstDsp.customer_id) : null;
              setDelForm({
                dispatch_id: firstDsp?.dispatch_id || '',
                delivery_address: cust?.address || '',
                receiver_name: cust?.customer_name || '',
                receiver_phone: sanitizePhone(cust?.phone || ''),
                delivery_status: 'PENDING',
                delivered_qty: '',
              });
              setDelOpen(true);
            }}><Plus className="w-3.5 h-3.5" /> New Delivery</Button>}
          </div>
        }
      />
      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'dispatches', label: 'Vehicle Dispatches' }, { id: 'deliveries', label: 'Delivery Register' }]} />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal
        open={dspOpen}
        onClose={() => setDspOpen(false)}
        title="Plan Vehicle Dispatch & Gate Pass"
        subtitle="Select Sales Order or Invoice, assign transporter carrier, vehicle number & quantity to ship"
        width="max-w-2xl"
      >
        <form onSubmit={createDispatch} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12px] font-extrabold uppercase tracking-wider text-[#0F1E36]">
                Select Order / Invoice Reference <span className="text-red-600">*</span>
              </label>
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {dispatchRefOptions.length} OF {totalDispatchRefs} AVAILABLE TO DISPATCH
              </span>
            </div>
            <SearchableSelect
              options={dispatchRefOptions}
              value={dspForm.ref_value}
              onChange={handleDispatchRefChange}
              placeholder={dispatchRefOptions.length ? 'Select Sales Order or Invoice...' : 'No pending Sales Orders or Invoices available'}
              searchPlaceholder="Search order, invoice, or customer..."
              required={dispatchRefOptions.length > 0}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Transporter / Carrier Name" required>
              <input
                className={inputClass}
                required
                placeholder="e.g. V-Trans India Ltd"
                value={dspForm.transporter_name}
                onChange={(e) => setDspForm({ ...dspForm, transporter_name: e.target.value })}
              />
            </Field>
            <Field label="Vehicle Number" required>
              <input
                className={`${inputClass} uppercase font-mono`}
                required
                placeholder="e.g. GJ-05-BX-1000"
                value={dspForm.vehicle_number}
                onChange={(e) => setDspForm({ ...dspForm, vehicle_number: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="Driver Name" required>
              <input
                className={inputClass}
                required
                placeholder="e.g. Ramesh Kumar"
                value={dspForm.driver_name}
                onChange={(e) => setDspForm({ ...dspForm, driver_name: e.target.value })}
              />
            </Field>
            <Field label="Driver Phone Number" required hint="10 digits only">
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{10}"
                title="Enter a valid 10-digit phone number"
                placeholder="9876543210"
                className={inputClass}
                required
                value={dspForm.driver_phone}
                onChange={(e) => setDspForm({ ...dspForm, driver_phone: sanitizePhone(e.target.value) })}
              />
            </Field>
            <Field label="Dispatch Date" required>
              <input
                type="date"
                className={inputClass}
                required
                value={dspForm.dispatch_date}
                onChange={(e) => setDspForm({ ...dspForm, dispatch_date: e.target.value })}
              />
            </Field>
            <Field label="Dispatch Location Dock" required>
              <SearchableSelect
                options={locations.map((l) => ({
                  value: l.location_id,
                  label: `${l.location_name}`,
                  sub: l.location_type || '',
                }))}
                value={dspForm.location_id}
                onChange={(val) => setDspForm({ ...dspForm, location_id: val })}
                placeholder="Select dock / location..."
                searchPlaceholder="Search location..."
                required={locations.length > 0}
              />
            </Field>
          </div>

          <div className="pt-3 border-t border-[#DCE5E1] space-y-2.5">
            <div>
              <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#0F1E36]">Quantity to Load &amp; Baling</p>
              <p className="text-[12px] text-slate-500">Edit either field, the other updates automatically</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Field label="Quantity to Load">
                <input
                  type="number"
                  min="0"
                  step="any"
                  className={`${inputClass} tabular-nums`}
                  placeholder="Enter quantity"
                  value={dspForm.load_qty}
                  onChange={(e) => handleLoadQtyChange(e.target.value)}
                />
              </Field>
              <Field
                label="No. of Bales / Packages"
                hint={Number(dspForm.qty_per_bale) > 1 ? `Auto-synced from pack size: 1 pack = ${dspForm.qty_per_bale} PCS` : undefined}
              >
                <input
                  type="number"
                  min="0"
                  step="1"
                  className={`${inputClass} tabular-nums`}
                  placeholder="Auto-calculated"
                  value={dspForm.bales_count}
                  onChange={(e) => handleBalesChange(e.target.value)}
                />
              </Field>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setDspOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit">
              <Truck className="w-4 h-4" /> Confirm &amp; Plan Dispatch
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Create Delivery Record">
        <form onSubmit={createDelivery} className="space-y-3">
          <Field label="Dispatch" required>
            <SearchableSelect
              options={dispatches
                .filter((d) => {
                  const refs = d.invoice_references_embedded || [];
                  if (refs.length === 0) return false;
                  return refs.every((ref) => {
                    const inv = invoices.find((i) => i.invoice_id === ref.invoice_id);
                    return isInvoiceDispatchEligible(inv);
                  });
                })
                .map((d) => {
                  const cust = customers.find((c) => c.customer_id === d.customer_id);
                  const custInfo = [cust?.customer_name, cust?.phone].filter(Boolean).join(' · ');
                  return {
                    value: d.dispatch_id,
                    label: `${d.dispatch_number} (${d.vehicle_number})`,
                    sub: custInfo || d.status || '',
                  };
                })}
              value={delForm.dispatch_id}
              onChange={(selectedId) => {
                const dsp = dispatches.find((d) => d.dispatch_id === selectedId);
                const cust = dsp ? customers.find((c) => c.customer_id === dsp.customer_id) : null;
                setDelForm({
                  ...delForm,
                  dispatch_id: selectedId,
                  receiver_name: cust?.customer_name || delForm.receiver_name,
                  receiver_phone: cust?.phone ? sanitizePhone(cust.phone) : delForm.receiver_phone,
                  delivery_address: cust?.address || delForm.delivery_address,
                });
              }}
              placeholder="Select dispatch..."
              searchPlaceholder="Search dispatch, vehicle, customer, or phone..."
              required
            />
          </Field>
          <Field label="Receiver Name" required><input className={inputClass} required value={delForm.receiver_name} onChange={(e) => setDelForm({ ...delForm, receiver_name: e.target.value })} /></Field>
          <Field label="Receiver Phone" required hint="10 digits only"><input type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="Enter a valid 10-digit phone number" placeholder="9876543210" className={inputClass} required value={delForm.receiver_phone} onChange={(e) => setDelForm({ ...delForm, receiver_phone: sanitizePhone(e.target.value) })} /></Field>
          <Field label="Delivery Address" required><input className={inputClass} required value={delForm.delivery_address} onChange={(e) => setDelForm({ ...delForm, delivery_address: e.target.value })} /></Field>
          <Field label="Status"><select className={selectClass} value={delForm.delivery_status} onChange={(e) => setDelForm({ ...delForm, delivery_status: e.target.value })}><option>PENDING</option><option>IN_TRANSIT</option><option>PARTIALLY_DELIVERED</option><option>DELIVERED</option><option>FAILED</option></select></Field>
          {delForm.delivery_status === 'PARTIALLY_DELIVERED' && (() => {
            const maxQ = dispatchMaxQty(delForm.dispatch_id);
            return (
              <Field label="Quantity Delivered" required hint={maxQ ? `Must be less than total dispatched quantity (${maxQ})` : 'Enter the quantity actually delivered'}>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  max={maxQ ? Math.max(0.001, Number((maxQ - 0.001).toFixed(3))) : undefined}
                  required
                  className={`${inputClass} tabular-nums`}
                  placeholder="Enter delivered quantity"
                  value={delForm.delivered_qty}
                  onChange={(e) => setDelForm({ ...delForm, delivered_qty: e.target.value })}
                />
              </Field>
            );
          })()}
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setDelOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Save Delivery</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(viewDsp)} onClose={() => setViewDsp(null)} title={`Dispatch — ${viewDsp ? shortId(viewDsp.dispatch_id, viewDsp.dispatch_number) : ''}`} width="max-w-xl">
        {viewDsp && (
          <div className="space-y-4">
            <TransactionContextPanel entityType="dispatch" entityId={viewDsp.dispatch_id} currentKey="DSP" />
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

      <Modal open={Boolean(viewDel)} onClose={() => setViewDel(null)} title={`Delivery — ${viewDel ? shortId(viewDel.delivery_id, viewDel.delivery_number) : ''}`} width="max-w-xl">
        {viewDel && (
          <div className="space-y-4">
            <TransactionContextPanel entityType="delivery" entityId={viewDel.delivery_id} currentKey="DEL" />
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Dispatch #</p><p className="font-mono font-bold text-[#174236] mt-0.5">{dispatchLabel(viewDel.dispatch_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewDel.delivery_status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Receiver</p><p className="font-semibold text-slate-700 mt-0.5">{viewDel.receiver_name}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Phone</p><p className="font-semibold text-slate-700 mt-0.5">{viewDel.receiver_phone || '—'}</p></div>
              {viewDel.delivered_qty != null && (
                <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Quantity Delivered</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{viewDel.delivered_qty}</p></div>
              )}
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
          {editDelStatus === 'PARTIALLY_DELIVERED' && (() => {
            const maxQ = editDel ? dispatchMaxQty(editDel.dispatch_id) : null;
            return (
              <Field label="Quantity Delivered" required hint={maxQ ? `Must be less than total dispatched quantity (${maxQ})` : 'Enter the quantity actually delivered'}>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  max={maxQ ? Math.max(0.001, Number((maxQ - 0.001).toFixed(3))) : undefined}
                  required
                  className={`${inputClass} tabular-nums`}
                  placeholder="Enter delivered quantity"
                  value={editDelQty}
                  onChange={(e) => setEditDelQty(e.target.value)}
                />
              </Field>
            );
          })()}
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setEditDel(null)}>Cancel</Button><Button variant="primary" type="submit">Update</Button></div>
        </form>
      </Modal>
    </div>
  );
}
