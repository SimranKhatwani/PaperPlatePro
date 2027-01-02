/**
 * @file Module 7: Production — Work Orders, Material Issue, Production Entry & Packaging.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Plus, RefreshCw, AlertTriangle, CheckCircle2, ClipboardList, Trash2 } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { TransactionContextPanel } from '../ui/TransactionContextPanel.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';
import { convertUnitQty, effectiveConsumptionPerPiece } from '../../utils/yieldCalculator.js';

export function ProductionModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('pending');
  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [locations, setLocations] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [salesOrders, setSalesOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [productions, setProductions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const todayStr = () => new Date().toISOString().slice(0, 10);
  const plusDaysStr = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };

  const [woOpen, setWoOpen] = useState(false);
  const [woSaving, setWoSaving] = useState(false);
  const [selectedBomMatId, setSelectedBomMatId] = useState('');
  const [extraBomMats, setExtraBomMats] = useState([]);
  const [bomOverrides, setBomOverrides] = useState({}); // { [material_id]: { qty_per_unit?, wastage_percent?, required_qty? } }
  const [woForm, setWoForm] = useState({
    sales_order_id: '',
    work_order_date: todayStr(),
    target_completion_date: plusDaysStr(7),
    priority: 'NORMAL',
    production_notes: '',
    internal_remarks: '',
    items: [], // [{ product_id, product_name, item_code, unit, ordered_qty, already_planned, already_produced, pending_qty, planned_qty, bom_count }]
  });

  const [issueOpen, setIssueOpen] = useState(false);
  const [issueForm, setIssueForm] = useState({ work_order_id: '', material_id: '', location_id: '', issued_qty: '', roll_id: '' });

  const [peOpen, setPeOpen] = useState(false);
  const [peForm, setPeForm] = useState({ work_order_id: '', produced_qty: '' });

  const [pkgOpen, setPkgOpen] = useState(false);
  const [pkgForm, setPkgForm] = useState({ production_id: '', location_id: '', packed_qty: '', packaging_type: 'CARTON' });

  const [viewWo, setViewWo] = useState(null);
  const [viewPkg, setViewPkg] = useState(null);
  const [viewQc, setViewQc] = useState(null);

  // Approve Outbound QC popup state
  const [approveQcItem, setApproveQcItem] = useState(null);
  const [approveQcSaving, setApproveQcSaving] = useState(false);
  const [approveQcForm, setApproveQcForm] = useState({
    inspected_qty: '',
    passed_qty: '',
    rejected_qty: '0',
    remarks: '',
  });

  // Move to WIP popup state
  const [wipOpen, setWipOpen] = useState(false);
  const [wipSaving, setWipSaving] = useState(false);
  const [wipSo, setWipSo] = useState(null);
  const [wipForm, setWipForm] = useState({
    product_id: '',
    production_qty: '',
    start_date: todayStr(),
    expected_completion_date: plusDaysStr(7),
    priority: 'NORMAL',
    shift: 'MORNING',
    production_notes: '',
  });

  // Send to Outbound QC popup state
  const [sendQcOpen, setSendQcOpen] = useState(false);
  const [sendQcSaving, setSendQcSaving] = useState(false);
  const [sendQcWo, setSendQcWo] = useState(null);
  const [sendQcForm, setSendQcForm] = useState({
    actual_produced_qty: '',
    production_rejected_qty: '0',
    production_date: todayStr(),
    production_notes: '',
    qc_transfer_qty: '',
    qc_submission_date: todayStr(),
    qc_remarks: '',
  });

  const loadRefs = useCallback(async () => {
    try {
      const [fgRes, rmRes, lRes, woRes, peRes, soRes, cRes] = await Promise.all([
        api.get('/finished-goods', { params: { limit: 100 } }),
        api.get('/raw-materials', { params: { limit: 100 } }),
        api.get('/stock-locations', { params: { branch_id: activeBranchId || undefined } }),
        api.get('/work-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/production-entries', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/sales-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }).catch(() => null),
        api.get('/customers', { params: { limit: 100 } }).catch(() => null),
      ]);
      setProducts(extractItems(fgRes));
      setMaterials(extractItems(rmRes));
      setLocations(extractItems(lRes));
      setWorkOrders(extractItems(woRes));
      setProductions(extractItems(peRes));
      setSalesOrders(soRes ? extractItems(soRes) : []);
      setCustomers(cRes ? extractItems(cRes) : []);
    } catch {
      // handled per tab
    }
  }, [activeBranchId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'pending') {
        const [woAllRes, soAllRes] = await Promise.all([
          api.get('/work-orders', { params: { ...params, limit: 100 } }),
          api.get('/sales-orders', { params: { ...params, limit: 100 } }).catch(() => null),
        ]);
        const allWos = extractItems(woAllRes);
        const pendingWos = allWos.filter((w) => w.status === 'PENDING');
        const activeWos = allWos.filter((w) => ['WORK_IN_PROCESS', 'PACKAGING', 'COMPLETED'].includes(w.status));
        const allSos = soAllRes ? extractItems(soAllRes) : [];
        const eligibleSos = allSos.filter((so) => ['CONFIRMED', 'IN_PRODUCTION'].includes(so.status));

        // Calculate remaining unallocated qty for each eligible Sales Order
        const allocatedBySoProd = {};
        for (const aw of activeWos) {
          if (!aw.sales_order_id) continue;
          for (const pi of aw.production_items_embedded || []) {
            const k = `${aw.sales_order_id}::${pi.product_id}`;
            allocatedBySoProd[k] = (allocatedBySoProd[k] || 0) + Number(pi.planned_qty || 0);
          }
        }

        const pendingSoRows = eligibleSos
          .map((so) => {
            let totalRemaining = 0;
            let totalOrdered = 0;
            for (const item of so.items_embedded || []) {
              const ordered = Number(item.ordered_qty || 0);
              const allocated = allocatedBySoProd[`${so.sales_order_id}::${item.product_id}`] || 0;
              totalOrdered += ordered;
              totalRemaining += Math.max(0, Number((ordered - allocated).toFixed(3)));
            }
            return { so, totalOrdered, totalRemaining };
          })
          .filter(({ totalRemaining }) => totalRemaining > 0)
          .map(({ so, totalRemaining }) => ({
            work_order_id: `PENDING_SO_${so.sales_order_id}`,
            work_order_number: 'Awaiting WIP',
            sales_order_id: so.sales_order_id,
            planned_qty: Number(totalRemaining.toFixed(3)),
            BOM_snapshot_embedded: [],
            status: so.status,
            _isSalesOrder: true,
            _salesOrder: so,
            _allocatedMap: allocatedBySoProd,
          }));

        const pendingWoIds = new Set(
          pendingWos
            .filter((w) => {
              if (!w.sales_order_id) return true;
              const so = eligibleSos.find((s) => s.sales_order_id === w.sales_order_id);
              if (!so) return true;
              return (so.items_embedded || []).some((it) => {
                const ordered = Number(it.ordered_qty || 0);
                const alloc = allocatedBySoProd[`${so.sales_order_id}::${it.product_id}`] || 0;
                return ordered - alloc > 0.001;
              });
            })
            .map((w) => w.sales_order_id)
            .filter(Boolean)
        );
        const visiblePendingWos = pendingWos.filter((w) => {
          if (!w.sales_order_id) return true;
          const so = allSos.find((s) => s.sales_order_id === w.sales_order_id);
          if (!so) return true;
          return (so.items_embedded || []).some((it) => {
            const ordered = Number(it.ordered_qty || 0);
            const alloc = allocatedBySoProd[`${so.sales_order_id}::${it.product_id}`] || 0;
            return ordered - alloc > 0.001;
          });
        });
        const merged = [
          ...visiblePendingWos,
          ...pendingSoRows.filter((row) => !pendingWoIds.has(row.sales_order_id) || row.status === 'IN_PRODUCTION'),
        ];
        setRows(merged);
      }
      if (tab === 'wip') {
        const [woWipRes, peAllRes] = await Promise.all([
          api.get('/work-orders', { params: { ...params, status: 'WORK_IN_PROCESS' } }),
          api.get('/production-entries', { params: { ...params, limit: 100 } }).catch(() => null),
        ]);
        const wipWos = extractItems(woWipRes);
        const allPes = peAllRes ? extractItems(peAllRes) : [];
        const producedByWo = {};
        for (const pe of allPes) {
          if (pe.status === 'CANCELLED') continue;
          producedByWo[pe.work_order_id] = (producedByWo[pe.work_order_id] || 0) + Number(pe.produced_qty || 0);
        }
        const remainingWip = wipWos
          .map((wo) => {
            const planned = Number(wo.planned_qty || 0);
            const produced = Number((producedByWo[wo.work_order_id] || 0).toFixed(3));
            const remaining = Math.max(0, Number((planned - produced).toFixed(3)));
            return {
              ...wo,
              planned_qty: remaining,
              _original_planned_qty: planned,
              _produced_so_far: produced,
            };
          })
          .filter((wo) => wo.planned_qty > 0);
        setRows(remainingWip);
      }
      if (tab === 'outboundQc') {
        setRows(extractItems(await api.get('/qc-inspections', { params: { ...params, qc_type: 'OUTBOUND', status: 'PENDING' } })));
      }
      if (tab === 'packaging') {
        const [pkgRes, qcAppRes] = await Promise.all([
          api.get('/packaging', { params }),
          api.get('/qc-inspections', { params: { ...params, qc_type: 'OUTBOUND', status: 'APPROVED' } }).catch(() => null),
        ]);
        const pkgs = extractItems(pkgRes);
        const approvedQcs = qcAppRes ? extractItems(qcAppRes) : [];
        const packedByProd = {};
        for (const pk of pkgs) {
          packedByProd[pk.production_id] = (packedByProd[pk.production_id] || 0) + Number(pk.packed_qty || 0);
        }
        const awaitingPackRows = approvedQcs
          .map((q) => {
            const passed = Number(q.passed_qty || 0);
            const packed = packedByProd[q.production_id] || 0;
            const remaining = Math.max(0, Number((passed - packed).toFixed(3)));
            return { q, remaining };
          })
          .filter(({ remaining }) => remaining > 0)
          .map(({ q, remaining }) => ({
            packaging_id: `AWAIT_PKG_${q.qc_id}`,
            packaging_date: q.inspection_date || q.updatedAt || q.createdAt,
            production_id: q.production_id,
            location_id: '',
            packed_qty: remaining,
            packaging_type: 'CARTON',
            status: 'READY_TO_PACK',
            _isReadyToPack: true,
            _qc: q,
          }));
        setRows([...awaitingPackRows, ...pkgs]);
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
    const onDataChanged = () => {
      load();
      loadRefs();
    };
    window.addEventListener('paperflow:data-changed', onDataChanged);
    return () => window.removeEventListener('paperflow:data-changed', onDataChanged);
  }, [load, loadRefs]);

  const eligibleSalesOrders = useMemo(
    () => salesOrders.filter((so) => ['CONFIRMED', 'IN_PRODUCTION'].includes(so.status)),
    [salesOrders]
  );

  const nextWoPreviewNumber = useMemo(() => {
    const year = new Date().getFullYear();
    const prefix = `WO-${year}-`;
    let maxSeq = 0;
    for (const w of workOrders) {
      const num = String(w.work_order_number || '');
      if (num.startsWith(prefix)) {
        const n = parseInt(num.slice(prefix.length), 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    return `${prefix}${String(maxSeq + 1).padStart(5, '0')}`;
  }, [workOrders]);

  const buildWoItemsForSo = useCallback(
    (so) => {
      if (!so) return [];
      const existingWos = workOrders.filter(
        (w) => w.sales_order_id === so.sales_order_id && w.status !== 'CANCELLED'
      );
      const plannedMap = {};
      const producedMap = {};
      for (const ew of existingWos) {
        for (const pi of ew.production_items_embedded || []) {
          plannedMap[pi.product_id] = (plannedMap[pi.product_id] || 0) + Number(pi.planned_qty || 0);
          producedMap[pi.product_id] = (producedMap[pi.product_id] || 0) + Number(pi.produced_qty || 0);
        }
      }
      return (so.items_embedded || []).map((line) => {
        const fg = products.find((p) => p.product_id === line.product_id);
        const ordered = Number(line.ordered_qty || 0);
        const alreadyPlanned = Number((plannedMap[line.product_id] || 0).toFixed(3));
        const alreadyProduced = Number((producedMap[line.product_id] || 0).toFixed(3));
        const pending = Math.max(0, Number((ordered - alreadyPlanned).toFixed(3)));
        return {
          product_id: line.product_id,
          product_name: line.product_name || fg?.product_name || shortId(line.product_id),
          item_code: fg?.item_code || shortId(line.product_id),
          unit: line.unit || fg?.unit || 'PCS',
          ordered_qty: ordered,
          already_planned: alreadyPlanned,
          already_produced: alreadyProduced,
          pending_qty: pending,
          planned_qty: pending > 0 ? String(pending) : '0',
          bom_count: (fg?.BOM_embedded || []).length,
        };
      });
    },
    [workOrders, products]
  );

  const openCreateWoModal = (presetSo = null) => {
    const so = presetSo || eligibleSalesOrders[0] || null;
    setWoForm({
      sales_order_id: so?.sales_order_id || '',
      work_order_date: todayStr(),
      target_completion_date: so?.expected_delivery_date
        ? String(so.expected_delivery_date).slice(0, 10)
        : plusDaysStr(7),
      priority: 'NORMAL',
      production_notes: '',
      internal_remarks: '',
      items: buildWoItemsForSo(so),
    });
    setWoOpen(true);
  };

  const selectedWoSo = useMemo(
    () => eligibleSalesOrders.find((s) => s.sales_order_id === woForm.sales_order_id) || null,
    [eligibleSalesOrders, woForm.sales_order_id]
  );

  const bomPreviewRows = useMemo(() => {
    const agg = new Map();
    for (const item of woForm.items) {
      const planned = Math.max(0, Number(item.planned_qty || 0) || 0);
      const fg = products.find((p) => p.product_id === item.product_id);
      for (const b of fg?.BOM_embedded || []) {
        const qtyPerUnit = Number(b.quantity_per_unit || 0);
        const wastagePct = Number(b.wastage_percent || 0);
        const req = planned * qtyPerUnit * (1 + wastagePct / 100);
        const mat = materials.find((m) => m.material_id === b.material_id);
        const key = b.material_id;
        if (agg.has(key)) {
          const prev = agg.get(key);
          prev.required_qty = Number((prev.required_qty + req).toFixed(3));
        } else {
          const avail = Number(mat?.current_stock || 0);
          agg.set(key, {
            material_id: b.material_id,
            material_name: b.material_name || mat?.material_name || shortId(b.material_id),
            unit: (b.unit || mat?.unit || 'KG').toUpperCase(),
            qty_per_unit: qtyPerUnit,
            wastage_percent: wastagePct,
            required_qty: Number(req.toFixed(3)),
            available_stock: avail,
          });
        }
      }
    }

    // Merge any manually selected raw materials from dropdown
    for (const matId of extraBomMats) {
      if (agg.has(matId)) continue;
      const mat = materials.find((m) => m.material_id === matId);
      if (!mat) continue;
      agg.set(matId, {
        material_id: mat.material_id,
        material_name: mat.material_name || shortId(mat.material_id),
        unit: (mat.unit || 'KG').toUpperCase(),
        qty_per_unit: 0,
        wastage_percent: 0,
        required_qty: 0,
        available_stock: Number(mat.current_stock || 0),
      });
    }

    // Also show currently present raw materials even if no BOM is linked yet
    const baseList = agg.size > 0
      ? Array.from(agg.values())
      : materials.map((mat) => ({
          material_id: mat.material_id,
          material_name: mat.material_name || shortId(mat.material_id),
          unit: (mat.unit || 'KG').toUpperCase(),
          qty_per_unit: 0,
          wastage_percent: 0,
          required_qty: 0,
          available_stock: Number(mat.current_stock || 0),
        }));

    const totalPlannedAll = woForm.items.reduce((s, it) => s + Math.max(0, Number(it.planned_qty || 0) || 0), 0);

    return baseList.map((r) => {
      const ov = bomOverrides[r.material_id] || {};
      const qtyPerUnit = ov.qty_per_unit !== undefined ? Number(ov.qty_per_unit || 0) : r.qty_per_unit;
      const wastagePct = ov.wastage_percent !== undefined ? Number(ov.wastage_percent || 0) : r.wastage_percent;
      const calcReq =
        ov.qty_per_unit !== undefined || ov.wastage_percent !== undefined
          ? Number((totalPlannedAll * qtyPerUnit * (1 + wastagePct / 100)).toFixed(3))
          : r.required_qty;
      const requiredQty = ov.required_qty !== undefined ? Number(ov.required_qty || 0) : calcReq;
      return {
        ...r,
        qty_per_unit: qtyPerUnit,
        wastage_percent: wastagePct,
        required_qty: requiredQty,
        shortage: Math.max(0, Number((requiredQty - r.available_stock).toFixed(3))),
      };
    });
  }, [woForm.items, products, materials, extraBomMats, bomOverrides]);

  const submitWo = async (isDraft = false) => {
    if (!woForm.sales_order_id) {
      toast('Please select an approved Sales Order.', 'error');
      return;
    }
    const validItems = woForm.items.filter((i) => Number(i.planned_qty) > 0);
    if (validItems.length === 0) {
      toast('Enter a planned production quantity greater than 0 for at least one product.', 'error');
      return;
    }
    for (const i of validItems) {
      const planned = Number(i.planned_qty);
      if (planned > i.pending_qty + 0.001) {
        toast(`Planned qty (${planned}) exceeds pending qty (${i.pending_qty}) for ${i.product_name}.`, 'error');
        return;
      }
    }
    setWoSaving(true);
    try {
      await api.post('/work-orders', {
        branch_id: selectedWoSo?.branch_id || activeBranchId,
        sales_order_id: woForm.sales_order_id,
        work_order_date: woForm.work_order_date,
        target_completion_date: woForm.target_completion_date || null,
        priority: woForm.priority,
        production_notes: woForm.production_notes.trim(),
        internal_remarks: woForm.internal_remarks.trim(),
        is_draft: Boolean(isDraft),
        production_items_embedded: validItems.map((i) => ({
          product_id: i.product_id,
          planned_qty: Number(i.planned_qty),
        })),
      });
      toast(isDraft ? 'Work order saved as draft.' : 'Work order created successfully.');
      setWoOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setWoSaving(false);
    }
  };

  // ---------------- Move to WIP Helpers ----------------
  const getWipLineStats = useCallback(
    (so, productId) => {
      if (!so || !productId) return { ordered: 0, allocated: 0, remaining: 0, line: null };
      const line = (so.items_embedded || []).find((i) => i.product_id === productId) || null;
      const ordered = Number(line?.ordered_qty || 0);
      let allocated = 0;
      for (const ew of workOrders) {
        if (ew.sales_order_id !== so.sales_order_id) continue;
        if (!['WORK_IN_PROCESS', 'PACKAGING', 'COMPLETED'].includes(ew.status)) continue;
        for (const pi of ew.production_items_embedded || []) {
          if (pi.product_id === productId) allocated += Number(pi.planned_qty || 0);
        }
      }
      allocated = Number(allocated.toFixed(3));
      const remaining = Math.max(0, Number((ordered - allocated).toFixed(3)));
      return { ordered, allocated, remaining, line };
    },
    [workOrders]
  );

  const openMoveToWip = async (soOrRow) => {
    const soId = soOrRow?._salesOrder?.sales_order_id || soOrRow?.sales_order_id;
    if (!soId) return;
    let freshSo = soOrRow?._salesOrder || soById(soId);
    try {
      const res = await api.get(`/sales-orders/${soId}`, { skipCache: true });
      if (res?.data) freshSo = res.data;
    } catch {
      // fallback to loaded SO
    }
    if (!freshSo) {
      toast('Could not load Sales Order details.', 'error');
      return;
    }
    const items = freshSo.items_embedded || [];
    const firstWithRemaining = items.find((it) => getWipLineStats(freshSo, it.product_id).remaining > 0) || items[0];
    const firstProdId = firstWithRemaining?.product_id || '';
    const stats = getWipLineStats(freshSo, firstProdId);

    setWipSo(freshSo);
    setWipForm({
      product_id: firstProdId,
      production_qty: stats.remaining > 0 ? String(stats.remaining) : '',
      start_date: todayStr(),
      expected_completion_date: freshSo.expected_delivery_date
        ? String(freshSo.expected_delivery_date).slice(0, 10)
        : plusDaysStr(7),
      priority: 'NORMAL',
      shift: 'MORNING',
      production_notes: '',
    });
    setWipOpen(true);
  };

  const wipStats = useMemo(
    () => getWipLineStats(wipSo, wipForm.product_id),
    [getWipLineStats, wipSo, wipForm.product_id]
  );

  const wipBomPreview = useMemo(() => {
    if (!wipForm.product_id) return [];
    const fg = products.find((p) => p.product_id === wipForm.product_id);
    const qty = Math.max(0, Number(wipForm.production_qty || 0) || 0);
    return (fg?.BOM_embedded || []).map((b) => {
      const mat = materials.find((m) => m.material_id === b.material_id);
      const qpu = Number(b.quantity_per_unit || 0);
      const waste = Number(b.wastage_percent || 0);
      const required = Number((qty * qpu * (1 + waste / 100)).toFixed(3));
      const available = Number(mat?.current_stock || 0);
      return {
        material_id: b.material_id,
        material_name: b.material_name || mat?.material_name || shortId(b.material_id),
        unit: (b.unit || mat?.unit || 'KG').toUpperCase(),
        required_qty: required,
        available_stock: available,
        shortage: Math.max(0, Number((required - available).toFixed(3))),
      };
    });
  }, [wipForm.product_id, wipForm.production_qty, products, materials]);

  const submitMoveToWip = async (e) => {
    e.preventDefault();
    if (!wipSo || !wipForm.product_id) return;
    const qty = Number(wipForm.production_qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast('Production quantity must be greater than zero.', 'error');
      return;
    }
    if (qty > wipStats.remaining + 0.001) {
      toast(`Production quantity (${qty}) cannot exceed remaining quantity (${wipStats.remaining}).`, 'error');
      return;
    }
    if (!wipForm.expected_completion_date) {
      toast('Expected completion date is required.', 'error');
      return;
    }
    if (wipForm.expected_completion_date < wipForm.start_date) {
      toast('Expected completion date cannot be earlier than start date.', 'error');
      return;
    }
    setWipSaving(true);
    try {
      const res = await api.post('/work-orders/move-to-wip', {
        branch_id: wipSo.branch_id || activeBranchId,
        sales_order_id: wipSo.sales_order_id,
        product_id: wipForm.product_id,
        production_qty: qty,
        start_date: wipForm.start_date,
        expected_completion_date: wipForm.expected_completion_date,
        priority: wipForm.priority,
        shift: wipForm.shift,
        production_notes: wipForm.production_notes.trim(),
      });
      const woNum = res?.data?.work_order?.work_order_number || '';
      const rem = res?.data?.remaining_qty ?? 0;
      toast(
        rem > 0
          ? `Moved to WIP — ${woNum} created! (${rem} remaining in Pending)`
          : `Moved to WIP — ${woNum} created!`
      );
      setWipOpen(false);
      setWipSo(null);
      await Promise.all([load(), loadRefs()]);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setWipSaving(false);
    }
  };

  // ---------------- Send to Outbound QC Helpers ----------------
  const getWoQcStats = useCallback(
    (wo) => {
      if (!wo) return { planned: 0, alreadyProduced: 0, alreadySentQc: 0, remainingProd: 0 };
      const planned = Number(wo._original_planned_qty ?? wo.planned_qty ?? 0);
      const entries = productions.filter((p) => p.work_order_id === wo.work_order_id && p.status !== 'CANCELLED');
      const alreadyProduced = Number(
        entries.reduce((s, p) => s + Number(p.produced_qty || 0), 0).toFixed(3)
      );
      const alreadySentQc = Number(
        entries.reduce((s, p) => s + Number(p.sent_to_qc_qty ?? p.produced_qty ?? 0), 0).toFixed(3)
      );
      const remainingProd = Math.max(0, Number((planned - alreadyProduced).toFixed(3)));
      return { planned, alreadyProduced, alreadySentQc, remainingProd };
    },
    [productions]
  );

  const openSendToQc = (wo) => {
    const stats = getWoQcStats(wo);
    setSendQcWo(wo);
    setSendQcForm({
      actual_produced_qty: stats.remainingProd > 0 ? String(stats.remainingProd) : '',
      production_rejected_qty: '0',
      production_date: todayStr(),
      production_notes: '',
      qc_transfer_qty: stats.remainingProd > 0 ? String(stats.remainingProd) : '',
      qc_submission_date: todayStr(),
      qc_remarks: '',
    });
    setSendQcOpen(true);
  };

  const sendQcStats = useMemo(() => {
    const base = getWoQcStats(sendQcWo);
    const actual = Math.max(0, Number(sendQcForm.actual_produced_qty || 0) || 0);
    const rejected = Math.max(0, Number(sendQcForm.production_rejected_qty || 0) || 0);
    const goodNow = Math.max(0, Number((actual - rejected).toFixed(3)));
    const sending = Math.max(0, Number(sendQcForm.qc_transfer_qty || 0) || 0);
    const remainingGoodNotSent = Math.max(0, Number((goodNow - sending).toFixed(3)));
    const remainingAfterProd = Math.max(0, Number((base.remainingProd - actual).toFixed(3)));
    return { ...base, actual, rejected, goodNow, sending, remainingGoodNotSent, remainingAfterProd };
  }, [getWoQcStats, sendQcWo, sendQcForm]);

  const submitSendToQc = async (e) => {
    e.preventDefault();
    if (!sendQcWo) return;
    const actual = Number(sendQcForm.actual_produced_qty);
    const rejected = Number(sendQcForm.production_rejected_qty || 0);
    const transfer = Number(sendQcForm.qc_transfer_qty);

    if (!Number.isFinite(actual) || actual <= 0) {
      toast('Actual produced quantity must be greater than zero.', 'error');
      return;
    }
    if (actual > sendQcStats.remainingProd + 0.001) {
      toast(`Actual produced (${actual}) cannot exceed remaining WO quantity (${sendQcStats.remainingProd}).`, 'error');
      return;
    }
    if (rejected < 0 || rejected > actual + 0.001) {
      toast('Production rejected quantity cannot exceed actual produced quantity.', 'error');
      return;
    }
    const good = Math.max(0, Number((actual - rejected).toFixed(3)));
    if (!Number.isFinite(transfer) || transfer <= 0) {
      toast('Quantity sending to QC must be greater than zero.', 'error');
      return;
    }
    if (transfer > good + 0.001) {
      toast(`QC transfer quantity (${transfer}) cannot exceed good produced quantity (${good}).`, 'error');
      return;
    }

    setSendQcSaving(true);
    try {
      const res = await api.post('/production-entries/send-to-qc', {
        branch_id: sendQcWo.branch_id || activeBranchId,
        work_order_id: sendQcWo.work_order_id,
        actual_produced_qty: actual,
        production_rejected_qty: rejected,
        qc_transfer_qty: transfer,
        production_date: sendQcForm.production_date,
        qc_submission_date: sendQcForm.qc_submission_date,
        production_notes: sendQcForm.production_notes.trim(),
        qc_remarks: sendQcForm.qc_remarks.trim(),
      });
      const qcId = res?.data?.qc_inspection?.qc_id || '';
      toast(`Sent ${transfer} to Outbound QC${qcId ? ` (${shortId(qcId)})` : ''}.`);
      setSendQcOpen(false);
      setSendQcWo(null);
      await Promise.all([load(), loadRefs()]);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSendQcSaving(false);
    }
  };

  const submitIssue = async (e) => {
    e.preventDefault();
    try {
      await api.post('/material-issues', {
        branch_id: activeBranchId,
        work_order_id: issueForm.work_order_id,
        materials_embedded: [{ material_id: issueForm.material_id, location_id: issueForm.location_id, issued_qty: Number(issueForm.issued_qty), roll_id: issueForm.roll_id || null }],
      });
      toast('Materials issued to work order.');
      setIssueOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const submitPe = async (e) => {
    e.preventDefault();
    try {
      await api.post('/production-entries', { branch_id: activeBranchId, work_order_id: peForm.work_order_id, produced_qty: Number(peForm.produced_qty) });
      toast('Production entry recorded (pending outbound QC).');
      setPeOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const submitPkg = async (e) => {
    e.preventDefault();
    try {
      await api.post('/packaging', { branch_id: activeBranchId, ...pkgForm, packed_qty: Number(pkgForm.packed_qty) });
      toast('Packaging approved — Finished Goods inventory updated!');
      setPkgOpen(false);
      await Promise.all([load(), loadRefs()]);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const locLabel = (id) => {
    const l = locations.find((x) => x.location_id === id);
    return l ? (l.location_code || l.location_name) : shortId(id);
  };

  const soLabel = (id) => {
    if (!id) return 'Internal';
    const so = salesOrders.find((x) => x.sales_order_id === id);
    return so ? so.order_number : shortId(id);
  };

  const createWoFromConfirmedSo = async (so) => {
    try {
      const items = (so.items_embedded || []).map((i) => ({
        product_id: i.product_id,
        planned_qty: Number(i.ordered_qty),
      }));
      if (items.length === 0) {
        toast('Sales order has no items.', 'error');
        return;
      }
      await api.post('/work-orders', {
        branch_id: so.branch_id || activeBranchId,
        sales_order_id: so.sales_order_id,
        production_items_embedded: items,
      });
      toast(`Work order created for ${so.order_number}.`);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const soById = (id) => salesOrders.find((x) => x.sales_order_id === id) || null;
  const customerName = (id) => {
    const c = customers.find((x) => x.customer_id === id);
    return c ? c.customer_name : '—';
  };
  const resolveItemUnitAndPack = (row, item, fg) => {
    const so = row?._salesOrder || soById(row?.sales_order_id);
    const soLine = so?.items_embedded?.find((l) => l.product_id === item?.product_id) || null;
    const unit = String(item?.unit || soLine?.unit || fg?.base_unit || fg?.unit || 'PCS').trim().toUpperCase();
    const ppp = unit === 'PCS'
      ? 1
      : Number(item?.pieces_per_pack || soLine?.pieces_per_pack || fg?.pieces_per_pack || 1) || 1;
    return { unit, ppp };
  };

  const productSummary = (r) => {
    const items = r._isSalesOrder ? (r._salesOrder?.items_embedded || []) : (r.production_items_embedded || []);
    if (items.length === 0) return '—';
    return items
      .map((i) => {
        const fg = products.find((p) => p.product_id === i.product_id);
        const name = i.product_name || fg?.product_name || shortId(i.product_id);
        const qty = i.ordered_qty ?? i.planned_qty ?? '';
        const { unit } = resolveItemUnitAndPack(r, i, fg);
        return `${name} (${qty}${unit ? ` ${unit}` : ''})`;
      })
      .join(', ');
  };

  const woColumns = [
    { key: 'work_order_number', label: 'WO #', render: (r) => r._isSalesOrder ? <span className="text-[12px] font-semibold text-amber-700 whitespace-nowrap">Awaiting WO</span> : <span className="font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap" title={r.work_order_id}>{shortId(r.work_order_id, r.work_order_number)}</span> },
    { key: 'sales_order_id', label: 'Sales Order', render: (r) => r.sales_order_id ? <span className="font-mono text-[12.5px] font-semibold text-slate-700 whitespace-nowrap" title={r.sales_order_id}>{soLabel(r.sales_order_id)}</span> : 'Internal' },
    {
      key: 'customer',
      label: 'Customer',
      render: (r) => {
        const so = r._salesOrder || soById(r.sales_order_id);
        return so ? <span className="font-semibold text-[#0F1E36] max-w-[140px] block leading-snug">{customerName(so.customer_id)}</span> : '—';
      },
    },
    {
      key: 'products',
      label: 'Product(s)',
      render: (r) => <span className="text-[12.5px] text-slate-700 max-w-[170px] block leading-snug">{productSummary(r)}</span>,
    },
    {
      key: 'delivery_date',
      label: 'Delivery',
      render: (r) => {
        const so = r._salesOrder || soById(r.sales_order_id);
        return so?.expected_delivery_date ? <span className="whitespace-nowrap">{formatDate(so.expected_delivery_date)}</span> : '—';
      },
    },
    {
      key: 'planned_qty',
      label: 'Qty',
      render: (r) => <span className="font-bold tabular-nums">{r.planned_qty}</span>,
    },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewWo(r)}
            className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
          </button>
          {tab === 'pending' && r.sales_order_id && can('work_orders:create') && (
            <button
              type="button"
              onClick={() => openMoveToWip(r)}
              className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
            >
              Move to WIP
            </button>
          )}
          {tab === 'wip' && !r._isSalesOrder && can('production:create') && (
            <button
              type="button"
              onClick={() => openSendToQc(r)}
              title="Send to Outbound QC"
              className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
            >
              Send to QC
            </button>
          )}
        </div>
      ),
    },
  ];

  const getPkgProductInfo = (productionId) => {
    const prod = productions.find((x) => x.production_id === productionId);
    const wo = prod ? workOrders.find((w) => w.work_order_id === prod.work_order_id) : null;
    const woItem = wo?.production_items_embedded?.[0] || null;
    const fg = woItem ? products.find((p) => p.product_id === woItem.product_id) : null;
    const so = wo?.sales_order_id ? salesOrders.find((s) => s.sales_order_id === wo.sales_order_id) : null;
    const soLine = so?.items_embedded?.find((l) => l.product_id === woItem?.product_id) || so?.items_embedded?.[0] || null;
    const rawUnit = String(soLine?.unit || fg?.selling_unit || 'CARTON').trim().toUpperCase();
    const defaultType = ['PACK', 'BOX', 'BUNDLE', 'CARTON'].includes(rawUnit) ? rawUnit : 'CARTON';
    const piecesPerPack = Math.max(1, Number(soLine?.pieces_per_pack || fg?.pieces_per_pack || 1) || 1);
    return { fg, wo, so, defaultType, piecesPerPack };
  };

  const pkgColumns = [
    { key: 'packaging_id', label: 'Packaging Code', render: (r) => r._isReadyToPack ? <span className="text-[12px] font-semibold text-amber-700 whitespace-nowrap">Awaiting Packing</span> : <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.packaging_id}>{shortId(r.packaging_id)}</span> },
    { key: 'packaging_date', label: 'Date', render: (r) => formatDate(r.packaging_date) },
    {
      key: 'production_id',
      label: 'Sales Order',
      render: (r) => {
        const { so, wo } = getPkgProductInfo(r.production_id);
        const display = so?.order_number || (wo?.sales_order_id ? soLabel(wo.sales_order_id) : wo?.work_order_number || shortId(r.production_id));
        return (
          <span className="font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap" title={`Production: ${shortId(r.production_id)}`}>
            {display}
          </span>
        );
      },
    },
    { key: 'location_id', label: 'FG Location', render: (r) => r._isReadyToPack ? '—' : locLabel(r.location_id) },
    { key: 'packed_qty', label: 'Qty', render: (r) => <span className="font-bold tabular-nums">{r.packed_qty}</span> },
    { key: 'packaging_type', label: 'Type' },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          {r._isReadyToPack ? (
            can('packaging:create') && (
              <button
                type="button"
                onClick={() => {
                  const info = getPkgProductInfo(r.production_id);
                  setPkgForm({
                    production_id: r.production_id,
                    location_id: locations[0]?.location_id || '',
                    packed_qty: String(r.packed_qty),
                    packaging_type: info.defaultType || 'CARTON',
                  });
                  setPkgOpen(true);
                }}
                className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
              >
                Pack Goods
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() => setViewPkg(r)}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
            </button>
          )}
        </div>
      ),
    },
  ];

  const qcColumns = [
    { key: 'qc_id', label: 'QC Code', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.qc_id}>{shortId(r.qc_id)}</span> },
    {
      key: 'production_id',
      label: 'Sales Order',
      render: (r) => {
        const { so, wo } = getPkgProductInfo(r.production_id);
        const display = so?.order_number || (wo?.sales_order_id ? soLabel(wo.sales_order_id) : wo?.work_order_number || shortId(r.production_id));
        return (
          <span className="font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap" title={`Production: ${shortId(r.production_id)}`}>
            {display}
          </span>
        );
      },
    },
    { key: 'inspected_qty', label: 'Inspected', render: (r) => <span className="tabular-nums font-semibold">{r.inspected_qty}</span> },
    { key: 'passed_qty', label: 'Passed', render: (r) => <span className="tabular-nums font-semibold text-[#17523F]">{r.passed_qty}</span> },
    { key: 'rejected_qty', label: 'Rejected', render: (r) => <span className="tabular-nums font-semibold text-red-600">{r.rejected_qty}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewQc(r)}
            className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
          </button>
          {r.status === 'PENDING' && can('qc:approve') && (
            <button
              type="button"
              onClick={() => {
                setApproveQcItem(r);
                setApproveQcForm({
                  inspected_qty: String(r.inspected_qty ?? ''),
                  passed_qty: String(r.passed_qty ?? r.inspected_qty ?? ''),
                  rejected_qty: String(r.rejected_qty ?? 0),
                  remarks: r.remarks || '',
                });
              }}
              className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
            >
              Approve
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Production"
        subtitle="Work orders, work in process, outbound QC, and packaging into FG inventory."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => { load(); loadRefs(); }}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {tab === 'pending' && can('work_orders:create') && (
              <Button variant="primary" size="sm" onClick={() => openCreateWoModal()}>
                <Plus className="w-3.5 h-3.5" /> Work Order
              </Button>
            )}
          </div>
        }
      />

      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'pending', label: 'Pending for Production' },
          { id: 'wip', label: 'Work in Process' },
          { id: 'outboundQc', label: 'Outbound QC' },
          { id: 'packaging', label: 'Packaging' },
        ]}
      />
      <LiveTable
        columns={tab === 'packaging' ? pkgColumns : tab === 'outboundQc' ? qcColumns : woColumns}
        rows={rows}
        loading={loading}
        error={error}
        onRefresh={load}
      />

      <Modal
        open={woOpen}
        onClose={() => setWoOpen(false)}
        title="Create Work Order"
        subtitle="Plan production from an approved sales order with live BOM requirement preview"
        width="max-w-4xl"
      >
        <form onSubmit={(e) => { e.preventDefault(); submitWo(false); }} className="space-y-5">
          {/* A. Work Order Information */}
          <div className="space-y-3">
            <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236] border-b border-[#E6ECE9] pb-1.5">
              A. Work Order Information
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <Field label="Work Order Number">
                <input className={`${inputClass} bg-[#F4F8F6] font-mono font-bold text-[#174236]`} readOnly value={nextWoPreviewNumber} />
              </Field>
              <Field label="Source Sales Order" required>
                <select
                  className={selectClass}
                  required
                  value={woForm.sales_order_id}
                  onChange={(e) => {
                    const so = eligibleSalesOrders.find((s) => s.sales_order_id === e.target.value) || null;
                    setWoForm((prev) => ({
                      ...prev,
                      sales_order_id: e.target.value,
                      target_completion_date: so?.expected_delivery_date
                        ? String(so.expected_delivery_date).slice(0, 10)
                        : prev.target_completion_date,
                      items: buildWoItemsForSo(so),
                    }));
                  }}
                >
                  <option value="">-- Select Approved Sales Order --</option>
                  {eligibleSalesOrders.map((so) => (
                    <option key={so.sales_order_id} value={so.sales_order_id}>
                      {so.order_number} — {customerName(so.customer_id)} ({so.status})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Customer Name">
                <input
                  className={`${inputClass} bg-[#F4F8F6] font-semibold text-[#0F1E36]`}
                  readOnly
                  value={selectedWoSo ? customerName(selectedWoSo.customer_id) : '—'}
                />
              </Field>
              <Field label="Work Order Date" required>
                <input type="date" className={inputClass} required value={woForm.work_order_date} onChange={(e) => setWoForm({ ...woForm, work_order_date: e.target.value })} />
              </Field>
              <Field label="Target Completion Date">
                <input type="date" className={inputClass} value={woForm.target_completion_date} onChange={(e) => setWoForm({ ...woForm, target_completion_date: e.target.value })} />
              </Field>
              <Field label="Priority">
                <select className={selectClass} value={woForm.priority} onChange={(e) => setWoForm({ ...woForm, priority: e.target.value })}>
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </Field>
            </div>
          </div>

          {/* B. Product & Production Details */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-[#E6ECE9] pb-1.5">
              <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236]">
                B. Product &amp; Production Details
              </p>
              <button
                type="button"
                onClick={() => {
                  const fg = products[0];
                  if (!fg) return;
                  setWoForm((prev) => ({
                    ...prev,
                    items: [
                      ...prev.items,
                      {
                        product_id: fg.product_id,
                        product_name: fg.product_name,
                        item_code: fg.item_code || shortId(fg.product_id),
                        unit: fg.unit || 'PCS',
                        ordered_qty: 0,
                        already_planned: 0,
                        already_produced: 0,
                        pending_qty: 0,
                        planned_qty: '',
                        bom_count: (fg.BOM_embedded || []).length,
                      },
                    ],
                  }));
                }}
                className="inline-flex items-center gap-1 text-[12.5px] font-bold text-[#1E5345] hover:text-[#174236] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Finished Good
              </button>
            </div>
            <div className="rounded-xl border border-[#DCE5E1] overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[10.5px] uppercase">
                    <th className="px-2.5 py-2.5 font-bold">Finished Good</th>
                    <th className="px-1.5 py-2.5 font-bold">SKU</th>
                    <th className="px-1.5 py-2.5 font-bold text-right">Ordered</th>
                    <th className="px-1.5 py-2.5 font-bold text-right">Produced</th>
                    <th className="px-1.5 py-2.5 font-bold text-right">Pending</th>
                    <th className="px-1.5 py-2.5 font-bold text-right">Planned *</th>
                    <th className="px-1.5 py-2.5 font-bold">Unit</th>
                    {woForm.items.length > 1 && <th className="px-1.5 py-2.5 w-8"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {woForm.items.length === 0 ? (
                    <tr>
                      <td colSpan={woForm.items.length > 1 ? 8 : 7} className="px-4 py-6 text-center text-slate-400">
                        {eligibleSalesOrders.length === 0
                          ? 'No approved (CONFIRMED / IN_PRODUCTION) Sales Orders available.'
                          : 'Select an approved Sales Order above or click + Add Finished Good.'}
                      </td>
                    </tr>
                  ) : (
                    woForm.items.map((item, idx) => (
                      <tr key={`${item.product_id}-${idx}`}>
                        <td className="px-3 py-2">
                          <select
                            className="w-full px-2.5 py-1.5 text-[12.5px] font-semibold bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={item.product_id}
                            onChange={(e) => {
                              const fg = products.find((p) => p.product_id === e.target.value);
                              if (!fg) return;
                              setWoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((it, i) =>
                                  i === idx
                                    ? {
                                        ...it,
                                        product_id: fg.product_id,
                                        product_name: fg.product_name,
                                        item_code: fg.item_code || shortId(fg.product_id),
                                        unit: fg.unit || 'PCS',
                                        bom_count: (fg.BOM_embedded || []).length,
                                      }
                                    : it
                                ),
                              }));
                            }}
                          >
                            {products.map((fg) => (
                              <option key={fg.product_id} value={fg.product_id}>
                                {fg.item_code ? `${fg.item_code} — ` : ''}{fg.product_name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            className="w-[68px] px-1.5 py-1.5 font-mono text-[11.5px] font-semibold bg-white border border-[#CED9D4] rounded-lg text-[#174236] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={item.item_code}
                            onChange={(e) => {
                              const val = e.target.value;
                              setWoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((it, i) => (i === idx ? { ...it, item_code: val } : it)),
                              }));
                            }}
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            className="w-[60px] px-1.5 py-1.5 text-right text-[12px] tabular-nums bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={item.ordered_qty}
                            onChange={(e) => {
                              const val = e.target.value;
                              setWoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((it, i) => (i === idx ? { ...it, ordered_qty: val } : it)),
                              }));
                            }}
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            className="w-[60px] px-1.5 py-1.5 text-right text-[12px] tabular-nums bg-white border border-[#CED9D4] rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={item.already_produced}
                            onChange={(e) => {
                              const val = e.target.value;
                              setWoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((it, i) => (i === idx ? { ...it, already_produced: val } : it)),
                              }));
                            }}
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            className="w-[60px] px-1.5 py-1.5 text-right text-[12px] font-bold tabular-nums bg-white border border-[#CED9D4] rounded-lg text-amber-700 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={item.pending_qty}
                            onChange={(e) => {
                              const val = e.target.value;
                              setWoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((it, i) => (i === idx ? { ...it, pending_qty: val } : it)),
                              }));
                            }}
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            placeholder="0"
                            className="w-[64px] px-1.5 py-1.5 text-right text-[12.5px] font-bold bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={item.planned_qty}
                            onChange={(e) => {
                              const val = e.target.value;
                              setWoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((it, i) => (i === idx ? { ...it, planned_qty: val } : it)),
                              }));
                            }}
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            className="w-[56px] px-1.5 py-1.5 text-[11.5px] font-semibold uppercase bg-white border border-[#CED9D4] rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={item.unit}
                            onChange={(e) => {
                              const val = e.target.value.toUpperCase();
                              setWoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((it, i) => (i === idx ? { ...it, unit: val } : it)),
                              }));
                            }}
                          />
                        </td>
                        {woForm.items.length > 1 && (
                          <td className="px-1.5 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => setWoForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))}
                              className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* C. Raw Material Requirement (BOM Preview) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6ECE9] pb-1.5">
              <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236]">
                C. Raw Material Requirement (BOM Preview)
              </p>
              <span className="text-[11.5px] text-slate-500">Stock is not deducted until Material Issue</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="flex-1 min-w-[220px] px-3 py-2 text-[13px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                value={selectedBomMatId}
                onChange={(e) => setSelectedBomMatId(e.target.value)}
              >
                <option value="">-- Select Raw Material to view / include --</option>
                {materials.map((m) => (
                  <option key={m.material_id} value={m.material_id}>
                    {m.item_code ? `${m.item_code} — ` : ''}{m.material_name} (Stock: {m.current_stock ?? 0} {m.unit})
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!selectedBomMatId) return;
                  setExtraBomMats((prev) => (prev.includes(selectedBomMatId) ? prev : [...prev, selectedBomMatId]));
                  setSelectedBomMatId('');
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Add Material
              </Button>
            </div>
            <div className="rounded-xl border border-[#DCE5E1] overflow-x-auto no-scrollbar">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                    <th className="px-3.5 py-2.5 font-bold">Raw Material</th>
                    <th className="px-2.5 py-2.5 font-bold text-right">Qty / Unit</th>
                    <th className="px-2.5 py-2.5 font-bold text-right">Wastage %</th>
                    <th className="px-2.5 py-2.5 font-bold text-right">Required Qty</th>
                    <th className="px-2.5 py-2.5 font-bold text-right">Available Stock</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Shortage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {bomPreviewRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-5 text-center text-slate-400">
                        No BOM raw materials linked yet (configure BOM in Master Data → Finished Goods).
                      </td>
                    </tr>
                  ) : (
                    bomPreviewRows.map((rm) => (
                      <tr key={rm.material_id}>
                        <td className="px-3.5 py-2 font-semibold text-[#0F1E36]">{rm.material_name}</td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            className="w-[82px] px-2 py-1 text-right text-[12.5px] tabular-nums bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={bomOverrides[rm.material_id]?.qty_per_unit ?? rm.qty_per_unit}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBomOverrides((prev) => ({
                                ...prev,
                                [rm.material_id]: { ...prev[rm.material_id], qty_per_unit: val, required_qty: undefined },
                              }));
                            }}
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="w-[70px] px-2 py-1 text-right text-[12.5px] tabular-nums bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={bomOverrides[rm.material_id]?.wastage_percent ?? rm.wastage_percent}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBomOverrides((prev) => ({
                                ...prev,
                                [rm.material_id]: { ...prev[rm.material_id], wastage_percent: val, required_qty: undefined },
                              }));
                            }}
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            className="w-[90px] px-2 py-1 text-right text-[12.5px] font-bold tabular-nums bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E]"
                            value={bomOverrides[rm.material_id]?.required_qty ?? rm.required_qty}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBomOverrides((prev) => ({
                                ...prev,
                                [rm.material_id]: { ...prev[rm.material_id], required_qty: val },
                              }));
                            }}
                          />
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums font-semibold text-[#17523F]">{rm.available_stock} {rm.unit}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums">
                          {rm.shortage > 0 ? (
                            <span className="inline-flex items-center gap-1 font-bold text-red-600">
                              <AlertTriangle className="w-3.5 h-3.5" /> {rm.shortage} {rm.unit}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#17523F]">
                              <CheckCircle2 className="w-3.5 h-3.5" /> OK
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* D. Additional Information */}
          <div className="space-y-2.5">
            <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236] border-b border-[#E6ECE9] pb-1.5">
              D. Additional Information
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Field label="Production Notes">
                <textarea
                  rows={2}
                  className={inputClass}
                  placeholder="Machine setup, GSM instructions, packing notes..."
                  value={woForm.production_notes}
                  onChange={(e) => setWoForm({ ...woForm, production_notes: e.target.value })}
                />
              </Field>
              <Field label="Internal Remarks">
                <textarea
                  rows={2}
                  className={inputClass}
                  placeholder="Supervisor remarks or priority instructions..."
                  value={woForm.internal_remarks}
                  onChange={(e) => setWoForm({ ...woForm, internal_remarks: e.target.value })}
                />
              </Field>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setWoOpen(false)}>Cancel</Button>
            <Button variant="secondary" type="button" disabled={woSaving} onClick={() => submitWo(true)}>
              {woSaving ? 'Saving...' : 'Save as Draft'}
            </Button>
            <Button variant="accent" type="submit" disabled={woSaving}>
              <ClipboardList className="w-4 h-4" /> {woSaving ? 'Creating...' : 'Create Work Order'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={issueOpen} onClose={() => setIssueOpen(false)} title="Issue Material to Work Order">
        <form onSubmit={submitIssue} className="space-y-3">
          <Field label="Work Order" required><select className={selectClass} required value={issueForm.work_order_id} onChange={(e) => setIssueForm({ ...issueForm, work_order_id: e.target.value })}>{workOrders.map((w) => <option key={w.work_order_id} value={w.work_order_id}>{w.work_order_number} ({w.status})</option>)}</select></Field>
          <Field label="Raw Material" required><select className={selectClass} required value={issueForm.material_id} onChange={(e) => setIssueForm({ ...issueForm, material_id: e.target.value })}>{materials.map((m) => <option key={m.material_id} value={m.material_id}>{m.material_name}</option>)}</select></Field>
          <Field label="From Location" required><select className={selectClass} required value={issueForm.location_id} onChange={(e) => setIssueForm({ ...issueForm, location_id: e.target.value })}>{locations.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_name}</option>)}</select></Field>
          <Field label="Issued Qty" required><input type="number" step="0.001" required className={inputClass} value={issueForm.issued_qty} onChange={(e) => setIssueForm({ ...issueForm, issued_qty: e.target.value })} /></Field>
          <Field label="Roll ID (optional)"><input className={inputClass} value={issueForm.roll_id} onChange={(e) => setIssueForm({ ...issueForm, roll_id: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setIssueOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Issue</Button></div>
        </form>
      </Modal>

      <Modal open={peOpen} onClose={() => setPeOpen(false)} title="Record Production Entry">
        <form onSubmit={submitPe} className="space-y-3">
          <Field label="Work Order" required><select className={selectClass} required value={peForm.work_order_id} onChange={(e) => setPeForm({ ...peForm, work_order_id: e.target.value })}>{workOrders.map((w) => <option key={w.work_order_id} value={w.work_order_id}>{w.work_order_number} (planned: {w.planned_qty})</option>)}</select></Field>
          <Field label="Produced Qty" required><input type="number" step="0.001" required className={inputClass} value={peForm.produced_qty} onChange={(e) => setPeForm({ ...peForm, produced_qty: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setPeOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Record</Button></div>
        </form>
      </Modal>

      <Modal
        open={pkgOpen}
        onClose={() => setPkgOpen(false)}
        title="Pack & Approve Finished Goods"
        subtitle="Confirm quantity packed — approved goods are added directly to Finished Goods inventory"
        width="max-w-lg"
      >
        <form onSubmit={submitPkg} className="space-y-4">
          <Field label="Production Entry" required>
            <select className={selectClass} required value={pkgForm.production_id} onChange={(e) => setPkgForm({ ...pkgForm, production_id: e.target.value })}>
              {productions.map((p) => (
                <option key={p.production_id} value={p.production_id}>
                  {shortId(p.production_id)} ({p.status})
                </option>
              ))}
            </select>
          </Field>
          <Field label="FG Store Location" required>
            <select className={selectClass} required value={pkgForm.location_id} onChange={(e) => setPkgForm({ ...pkgForm, location_id: e.target.value })}>
              {locations.map((l) => (
                <option key={l.location_id} value={l.location_id}>
                  {l.location_name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Quantity to Pack" required hint={(() => {
              const p = productions.find((x) => x.production_id === pkgForm.production_id);
              const maxQ = p ? Number(p.sent_to_qc_qty ?? p.produced_qty ?? 0) : 0;
              return maxQ > 0 ? `Max available: ${maxQ}` : undefined;
            })()}>
              <input
                type="number"
                step="0.001"
                min="0.001"
                max={(() => {
                  const p = productions.find((x) => x.production_id === pkgForm.production_id);
                  const maxQ = p ? Number(p.sent_to_qc_qty ?? p.produced_qty ?? 0) : 0;
                  return maxQ > 0 ? maxQ : undefined;
                })()}
                required
                className={`${inputClass} font-bold text-[#174236]`}
                value={pkgForm.packed_qty}
                onChange={(e) => setPkgForm({ ...pkgForm, packed_qty: e.target.value })}
              />
            </Field>
            <Field label="Packaging Type">
              <select className={selectClass} value={pkgForm.packaging_type} onChange={(e) => setPkgForm({ ...pkgForm, packaging_type: e.target.value })}>
                <option value="CARTON">CARTON</option>
                <option value="BOX">BOX</option>
                <option value="PACK">PACK</option>
                <option value="BUNDLE">BUNDLE</option>
              </select>
            </Field>
          </div>
          {(() => {
            const info = getPkgProductInfo(pkgForm.production_id);
            const qty = Math.max(0, Number(pkgForm.packed_qty || 0));
            const pType = String(pkgForm.packaging_type || 'CARTON').toUpperCase();
            const showPacks = ['PACK', 'BOX', 'BUNDLE'].includes(pType) && info.piecesPerPack > 1 && qty > 0;
            const completePacks = showPacks ? Math.floor(qty / info.piecesPerPack) : 0;
            const loosePcs = showPacks ? Number((qty % info.piecesPerPack).toFixed(3)) : 0;
            return (
              <div className="rounded-lg bg-[#F4F9F6] border border-[#CFE2DA] px-3.5 py-2.5 text-[12.5px] text-[#174236] space-y-1">
                <p>
                  Approving will post <strong>{pkgForm.packed_qty || 0}</strong> units directly into <strong>Inventory &rarr; Finished Goods</strong>.
                </p>
                {showPacks && (
                  <p className="font-bold text-[#17523F]">
                    Forms: {completePacks} {pType}
                    {loosePcs > 0 ? ` + ${loosePcs} PCS loose` : ''}
                    <span className="font-normal text-slate-600"> (1 {pType} = {info.piecesPerPack} PCS)</span>
                  </p>
                )}
              </div>
            );
          })()}
          <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setPkgOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit">Approve &amp; Update FG Stock</Button>
          </div>
        </form>
      </Modal>
      <Modal open={Boolean(viewWo)} onClose={() => setViewWo(null)} title={viewWo?._isSalesOrder ? `Sales Order — ${soLabel(viewWo.sales_order_id)}` : `Work Order — ${viewWo ? shortId(viewWo.work_order_id, viewWo.work_order_number) : ''}`} width="max-w-xl">
        {viewWo && (() => {
          const linkedSo = viewWo._salesOrder || soById(viewWo.sales_order_id);
          const itemRows = viewWo._isSalesOrder ? (linkedSo?.items_embedded || []) : (viewWo.production_items_embedded || []);
          return (
            <div className="space-y-4">
              <TransactionContextPanel
                entityType={viewWo._isSalesOrder ? 'sales-order' : 'work-order'}
                entityId={viewWo._isSalesOrder ? viewWo.sales_order_id : viewWo.work_order_id}
                currentKey={viewWo._isSalesOrder ? 'SO' : 'WO'}
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Sales Order</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{linkedSo ? soLabel(viewWo.sales_order_id) : 'Internal (Stock WO)'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">{linkedSo ? 'Customer' : 'Source'}</p><p className="font-bold text-[#0F1E36] mt-0.5">{linkedSo ? customerName(linkedSo.customer_id) : 'General Stock'}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewWo.status} /></div></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">{linkedSo ? 'Order Date' : 'WO Start Date'}</p><p className="font-semibold text-slate-700 mt-0.5">{linkedSo?.order_date ? formatDate(linkedSo.order_date) : (viewWo.start_date || viewWo.createdAt ? formatDate(viewWo.start_date || viewWo.createdAt) : '—')}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">{linkedSo ? 'Delivery Date' : 'Target Date'}</p><p className="font-semibold text-slate-700 mt-0.5">{linkedSo?.expected_delivery_date ? formatDate(linkedSo.expected_delivery_date) : (viewWo.target_completion_date ? formatDate(viewWo.target_completion_date) : '—')}</p></div>
                <div>
                  <p className="text-[11px] font-bold uppercase text-slate-400">{linkedSo ? 'Order Total' : 'Planned Qty'}</p>
                  <p className="font-bold text-[#17523F] mt-0.5 tabular-nums">
                    {linkedSo
                      ? formatINR(linkedSo.total_amount)
                      : itemRows.map((it) => `${it.planned_qty ?? it.ordered_qty ?? 0} ${it.unit || ''}`).join(', ') || '—'}
                  </p>
                </div>
              </div>

              {itemRows.length > 0 && (
                <div className="rounded-xl border border-[#DCE5E1] overflow-hidden">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                        <th className="px-3.5 py-2 font-bold">Product</th>
                        <th className="px-3.5 py-2 font-bold text-right">Qty</th>
                        <th className="px-3.5 py-2 font-bold text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {itemRows.map((it, idx) => {
                        const fg = products.find((p) => p.product_id === it.product_id);
                        return (
                          <tr key={idx}>
                            <td className="px-3.5 py-2 font-semibold text-[#0F1E36]">{it.product_name || fg?.product_name || shortId(it.product_id)}</td>
                            <td className="px-3.5 py-2 text-right font-bold tabular-nums">{it.ordered_qty ?? it.planned_qty} {it.unit || fg?.unit || ''}</td>
                            <td className="px-3.5 py-2 text-right tabular-nums text-slate-600">{it.unit_price !== undefined ? formatINR(it.unit_price) : '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {(viewWo.BOM_snapshot_embedded || []).length > 0 && (
                <div className="rounded-xl border border-[#DCE5E1] overflow-hidden">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                        <th className="px-3.5 py-2 font-bold">BOM Material</th>
                        <th className="px-3.5 py-2 font-bold text-right">Qty / Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {(viewWo.BOM_snapshot_embedded || []).map((b, idx) => (
                        <tr key={idx}>
                          <td className="px-3.5 py-2 font-semibold text-[#0F1E36]">{b.material_name || shortId(b.material_id)}</td>
                          <td className="px-3.5 py-2 text-right tabular-nums">{b.quantity_required ?? b.qty_per_unit ?? b.required_qty ?? '—'} {b.unit || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end gap-2">
                {viewWo._isSalesOrder && can('work_orders:create') && (
                  <Button size="sm" variant="primary" onClick={() => { const so = viewWo._salesOrder; setViewWo(null); createWoFromConfirmedSo(so); }}>
                    Start WO
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setViewWo(null)}>Close</Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal open={Boolean(viewPkg)} onClose={() => setViewPkg(null)} title={`Packaging — ${viewPkg ? shortId(viewPkg.packaging_id) : ''}`} width="max-w-xl">
        {viewPkg && (() => {
          const info = getPkgProductInfo(viewPkg.production_id);
          const qty = Math.max(0, Number(viewPkg.packed_qty || 0));
          const pType = String(viewPkg.packaging_type || '').toUpperCase();
          const showPacks = ['PACK', 'BOX', 'BUNDLE'].includes(pType) && info.piecesPerPack > 1 && qty > 0;
          const completePacks = showPacks ? Math.floor(qty / info.piecesPerPack) : 0;
          const loosePcs = showPacks ? Number((qty % info.piecesPerPack).toFixed(3)) : 0;
          return (
            <div className="space-y-4">
              <TransactionContextPanel entityType="packaging" entityId={viewPkg.packaging_id} currentKey="PKG" />
              <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Date</p><p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewPkg.packaging_date)}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewPkg.status} /></div></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Production Code</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{shortId(viewPkg.production_id)}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">FG Location</p><p className="font-semibold text-slate-700 mt-0.5">{locLabel(viewPkg.location_id)}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Packed Qty</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{viewPkg.packed_qty}</p></div>
                <div><p className="text-[11px] font-bold uppercase text-slate-400">Packaging Type</p><p className="font-semibold text-slate-700 mt-0.5">{viewPkg.packaging_type}</p></div>
                {showPacks && (
                  <div className="col-span-2 pt-2 border-t border-[#DCE5E1]">
                    <p className="text-[11px] font-bold uppercase text-slate-400">Packs Formed (1 {pType} = {info.piecesPerPack} PCS)</p>
                    <p className="font-extrabold text-[#17523F] mt-0.5 tabular-nums">
                      {completePacks} {pType}{loosePcs > 0 ? ` + ${loosePcs} PCS loose` : ''}
                    </p>
                  </div>
                )}
              </div>
              <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setViewPkg(null)}>Close</Button></div>
            </div>
          );
        })()}
      </Modal>
      <Modal open={Boolean(viewQc)} onClose={() => setViewQc(null)} title={`Outbound QC — ${viewQc ? shortId(viewQc.qc_id) : ''}`} width="max-w-xl">
        {viewQc && (
          <div className="space-y-4">
            <TransactionContextPanel entityType="qc-inspection" entityId={viewQc.qc_id} currentKey="QC" />
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Production Ref</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{shortId(viewQc.production_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewQc.status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Inspected Qty</p><p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{viewQc.inspected_qty}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Passed Qty</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{viewQc.passed_qty}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Rejected Qty</p><p className="font-bold text-red-600 mt-0.5 tabular-nums">{viewQc.rejected_qty}</p></div>
              {viewQc.remarks && (
                <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Remarks</p><p className="text-slate-700 mt-0.5">{viewQc.remarks}</p></div>
              )}
            </div>
            <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setViewQc(null)}>Close</Button></div>
          </div>
        )}
      </Modal>
      {/* Move to Work in Progress Modal */}
      <Modal
        open={wipOpen}
        onClose={() => !wipSaving && setWipOpen(false)}
        title="Move to Work in Progress"
        subtitle={wipSo ? `Sales Order: ${wipSo.order_number} — Allocate production quantity & create WIP Work Order` : ''}
        width="max-w-2xl"
      >
        {wipSo && (
          <form onSubmit={submitMoveToWip} className="space-y-5">
            {/* Section A: Sales Order Information (Read-only) */}
            <div className="space-y-2.5">
              <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236] border-b border-[#E6ECE9] pb-1.5">
                Section A — Sales Order Information
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#F4F8F6] border border-[#DCE5E1] rounded-xl p-3.5 text-[13px]">
                <div>
                  <p className="text-[10.5px] font-bold uppercase text-slate-400">Sales Order #</p>
                  <p className="font-mono font-bold text-[#174236] mt-0.5">{wipSo.order_number}</p>
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <p className="text-[10.5px] font-bold uppercase text-slate-400">Customer Name</p>
                  <p className="font-bold text-[#0F1E36] mt-0.5">{customerName(wipSo.customer_id)}</p>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <label className="block text-[10.5px] font-bold uppercase text-slate-400 mb-1">Finished Good / Product</label>
                  {(wipSo.items_embedded || []).length > 1 ? (
                    <select
                      className={`${selectClass} py-2 bg-white`}
                      value={wipForm.product_id}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const nextStats = getWipLineStats(wipSo, nextId);
                        setWipForm((prev) => ({
                          ...prev,
                          product_id: nextId,
                          production_qty: nextStats.remaining > 0 ? String(nextStats.remaining) : '',
                        }));
                      }}
                    >
                      {(wipSo.items_embedded || []).map((it) => {
                        const st = getWipLineStats(wipSo, it.product_id);
                        return (
                          <option key={it.product_id} value={it.product_id}>
                            {it.product_name || shortId(it.product_id)} (Remaining: {st.remaining} {it.unit || ''})
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <p className="font-semibold text-[#0F1E36]">{wipStats.line?.product_name || shortId(wipForm.product_id)}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10.5px] font-bold uppercase text-slate-400">Ordered Qty</p>
                  <p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{wipStats.ordered} {wipStats.line?.unit || ''}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-bold uppercase text-slate-400">Sent to Production</p>
                  <p className="font-semibold text-slate-700 mt-0.5 tabular-nums">{wipStats.allocated} {wipStats.line?.unit || ''}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-bold uppercase text-slate-400">Remaining Qty</p>
                  <p className="font-extrabold text-amber-700 mt-0.5 tabular-nums">{wipStats.remaining} {wipStats.line?.unit || ''}</p>
                </div>
              </div>
            </div>

            {/* Section B: Production Details */}
            <div className="space-y-2.5">
              <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236] border-b border-[#E6ECE9] pb-1.5">
                Section B — Production Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={`Production Quantity (${wipStats.line?.unit || 'QTY'})`} required hint={`Max remaining: ${wipStats.remaining}`}>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    max={wipStats.remaining}
                    required
                    className={`${inputClass} font-bold ${wipBomPreview.some((m) => m.shortage > 0) ? 'text-red-700 border-red-400' : 'text-[#174236]'}`}
                    value={wipForm.production_qty}
                    onChange={(e) => setWipForm({ ...wipForm, production_qty: e.target.value })}
                  />
                  {wipBomPreview.length > 0 && (
                    wipBomPreview.some((m) => m.shortage > 0) ? (
                      <div className="mt-1.5 space-y-0.5">
                        {wipBomPreview
                          .filter((m) => m.shortage > 0)
                          .map((m) => (
                            <p key={m.material_id} className="text-[11.5px] font-bold text-red-600">
                              ● {m.shortage} {m.unit} less raw material ({m.material_name}). Required: {m.required_qty} {m.unit} | Available: {m.available_qty} {m.unit}.
                            </p>
                          ))}
                      </div>
                    ) : (
                      <p className="text-[11.5px] font-semibold text-[#174236] mt-1">
                        ✓ Sufficient QC-passed raw material stock available.
                      </p>
                    )
                  )}
                </Field>
                <Field label="Priority">
                  <select className={selectClass} value={wipForm.priority} onChange={(e) => setWipForm({ ...wipForm, priority: e.target.value })}>
                    <option value="LOW">Low</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </Field>
                <Field label="Production Start Date" required>
                  <input type="date" required className={inputClass} value={wipForm.start_date} onChange={(e) => setWipForm({ ...wipForm, start_date: e.target.value })} />
                </Field>
                <Field label="Expected Completion Date" required>
                  <input type="date" required min={wipForm.start_date} className={inputClass} value={wipForm.expected_completion_date} onChange={(e) => setWipForm({ ...wipForm, expected_completion_date: e.target.value })} />
                </Field>
                <Field label="Production Shift">
                  <select className={selectClass} value={wipForm.shift} onChange={(e) => setWipForm({ ...wipForm, shift: e.target.value })}>
                    <option value="MORNING">Morning</option>
                    <option value="EVENING">Evening</option>
                    <option value="NIGHT">Night</option>
                  </select>
                </Field>
                <Field label="Production Notes (optional)">
                  <input className={inputClass} placeholder="Machine / shift instructions..." value={wipForm.production_notes} onChange={(e) => setWipForm({ ...wipForm, production_notes: e.target.value })} />
                </Field>
              </div>
            </div>

            {/* Section C: Raw Material Availability */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6ECE9] pb-1.5">
                <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236]">
                  Section C — Raw Material Availability
                </p>
                <span className="text-[11.5px] text-slate-500">Preview only — no stock deducted yet</span>
              </div>
              {wipBomPreview.some((m) => m.shortage > 0) && (
                <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[12.5px] text-amber-800">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Warning: Some BOM raw materials have insufficient stock for this quantity.
                </div>
              )}
              <div className="rounded-xl border border-[#DCE5E1] overflow-x-auto no-scrollbar">
                <table className="w-full text-left border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-slate-500 text-[11px] uppercase">
                      <th className="px-3.5 py-2 font-bold">Raw Material</th>
                      <th className="px-3 py-2 font-bold text-right">Required Qty</th>
                      <th className="px-3 py-2 font-bold text-right">Available Stock</th>
                      <th className="px-3.5 py-2 font-bold text-right">Shortage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2F0]">
                    {wipBomPreview.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3.5 py-4 text-center text-slate-400">
                          No BOM materials linked to this product yet.
                        </td>
                      </tr>
                    ) : (
                      wipBomPreview.map((rm) => (
                        <tr key={rm.material_id}>
                          <td className="px-3.5 py-2 font-semibold text-[#0F1E36]">{rm.material_name}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{rm.required_qty} {rm.unit}</td>
                          <td className="px-3 py-2 text-right font-semibold text-[#17523F] tabular-nums">{rm.available_stock} {rm.unit}</td>
                          <td className="px-3.5 py-2 text-right tabular-nums">
                            {rm.shortage > 0 ? (
                              <span className="inline-flex items-center gap-1 font-bold text-red-600">
                                <AlertTriangle className="w-3.5 h-3.5" /> {rm.shortage} {rm.unit}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#17523F]">
                                <CheckCircle2 className="w-3.5 h-3.5" /> OK
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {(() => {
              const reqQty = Number(wipForm.production_qty || 0);
              const invalidWip = reqQty <= 0 || reqQty > wipStats.remaining + 0.001;
              return (
                <div className="space-y-2 pt-2 border-t border-[#E6ECE9]">
                  {reqQty > wipStats.remaining + 0.001 && (
                    <p className="text-[12px] font-semibold text-red-600">
                      Production quantity ({reqQty}) cannot exceed remaining Sales Order quantity ({wipStats.remaining}).
                    </p>
                  )}
                  <div className="flex justify-end gap-2.5">
                    <Button variant="secondary" type="button" disabled={wipSaving} onClick={() => setWipOpen(false)}>Cancel</Button>
                    <Button variant="accent" type="submit" disabled={wipSaving || wipStats.remaining <= 0 || invalidWip}>
                      {wipSaving ? 'Moving to WIP...' : 'Confirm & Move to WIP'}
                    </Button>
                  </div>
                </div>
              );
            })()}
          </form>
        )}
      </Modal>
      {/* Send to Outbound QC Modal */}
      <Modal
        open={sendQcOpen}
        onClose={() => !sendQcSaving && setSendQcOpen(false)}
        title="Send to Outbound QC"
        subtitle={sendQcWo ? `Work Order: ${shortId(sendQcWo.work_order_id, sendQcWo.work_order_number)} — Record manufactured qty & submit to Quality Control` : ''}
        width="max-w-2xl"
      >
        {sendQcWo && (() => {
          const linkedSo = soById(sendQcWo.sales_order_id);
          const firstProd = (sendQcWo.production_items_embedded || [])[0];
          const unit = firstProd?.unit || 'PCS';
          return (
            <form onSubmit={submitSendToQc} className="space-y-5">
              {/* Section A: Work Order Information */}
              <div className="space-y-2.5">
                <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236] border-b border-[#E6ECE9] pb-1.5">
                  Section A — Work Order Information
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F4F8F6] border border-[#DCE5E1] rounded-xl p-3.5 text-[12.5px]">
                  <div>
                    <p className="text-[10.5px] font-bold uppercase text-slate-400">Work Order #</p>
                    <p className="font-mono font-bold text-[#174236] mt-0.5">{shortId(sendQcWo.work_order_id, sendQcWo.work_order_number)}</p>
                  </div>
                  <div>
                    <p className="text-[10.5px] font-bold uppercase text-slate-400">Sales Order #</p>
                    <p className="font-mono font-semibold text-slate-700 mt-0.5">{linkedSo ? linkedSo.order_number : 'Internal'}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[10.5px] font-bold uppercase text-slate-400">Customer Name</p>
                    <p className="font-bold text-[#0F1E36] mt-0.5">{linkedSo ? customerName(linkedSo.customer_id) : '—'}</p>
                  </div>
                  <div className="col-span-2 sm:col-span-4">
                    <p className="text-[10.5px] font-bold uppercase text-slate-400">Finished Good / Product</p>
                    <p className="font-semibold text-[#0F1E36] mt-0.5">{firstProd?.product_name || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[10.5px] font-bold uppercase text-slate-400">Planned Qty</p>
                    <p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">{sendQcStats.planned} {unit}</p>
                  </div>
                  <div>
                    <p className="text-[10.5px] font-bold uppercase text-slate-400">Already Produced</p>
                    <p className="font-semibold text-slate-700 mt-0.5 tabular-nums">{sendQcStats.alreadyProduced} {unit}</p>
                  </div>
                  <div>
                    <p className="text-[10.5px] font-bold uppercase text-slate-400">Sent to QC</p>
                    <p className="font-semibold text-slate-700 mt-0.5 tabular-nums">{sendQcStats.alreadySentQc} {unit}</p>
                  </div>
                  <div>
                    <p className="text-[10.5px] font-bold uppercase text-slate-400">Remaining Qty</p>
                    <p className="font-extrabold text-amber-700 mt-0.5 tabular-nums">{sendQcStats.remainingProd} {unit}</p>
                  </div>
                </div>
              </div>

              {/* Section B: Production Completion Details */}
              <div className="space-y-2.5">
                <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236] border-b border-[#E6ECE9] pb-1.5">
                  Section B — Production Completion Details
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <Field label={`Actual Produced (${unit})`} required hint={`Remaining: ${sendQcStats.remainingProd}`}>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      max={sendQcStats.remainingProd}
                      required
                      className={`${inputClass} font-bold text-[#174236]`}
                      value={sendQcForm.actual_produced_qty}
                      onChange={(e) => {
                        const val = e.target.value;
                        const rej = Number(sendQcForm.production_rejected_qty || 0);
                        const nextGood = Math.max(0, Number(((Number(val) || 0) - rej).toFixed(3)));
                        setSendQcForm((prev) => ({
                          ...prev,
                          actual_produced_qty: val,
                          qc_transfer_qty: nextGood > 0 ? String(nextGood) : '',
                        }));
                      }}
                    />
                  </Field>
                  <Field label={`Production Rejected (${unit})`} hint={`Max: ${sendQcStats.actual || sendQcStats.remainingProd}`}>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      max={sendQcStats.actual || sendQcStats.remainingProd}
                      className={inputClass}
                      value={sendQcForm.production_rejected_qty}
                      onChange={(e) => {
                        const val = e.target.value;
                        const prod = Number(sendQcForm.actual_produced_qty || 0);
                        const nextGood = Math.max(0, Number((prod - (Number(val) || 0)).toFixed(3)));
                        setSendQcForm((prev) => ({
                          ...prev,
                          production_rejected_qty: val,
                          qc_transfer_qty: nextGood > 0 ? String(nextGood) : '',
                        }));
                      }}
                    />
                  </Field>
                  <Field label="Production Date" required>
                    <input type="date" required className={inputClass} value={sendQcForm.production_date} onChange={(e) => setSendQcForm({ ...sendQcForm, production_date: e.target.value })} />
                  </Field>
                </div>
                <Field label="Production Notes (optional)">
                  <input className={inputClass} placeholder="Machine notes or rejection reason..." value={sendQcForm.production_notes} onChange={(e) => setSendQcForm({ ...sendQcForm, production_notes: e.target.value })} />
                </Field>
              </div>

              {/* Section C: QC Transfer Details */}
              <div className="space-y-2.5">
                <p className="text-[12px] font-bold uppercase tracking-wider text-[#174236] border-b border-[#E6ECE9] pb-1.5">
                  Section C — QC Transfer Details
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Field label={`Quantity Sending to QC (${unit})`} required hint={`Max good qty: ${sendQcStats.goodNow}`}>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      max={sendQcStats.goodNow}
                      required
                      className={`${inputClass} font-bold text-[#174236]`}
                      value={sendQcForm.qc_transfer_qty}
                      onChange={(e) => setSendQcForm({ ...sendQcForm, qc_transfer_qty: e.target.value })}
                    />
                  </Field>
                  <Field label="QC Submission Date" required>
                    <input type="date" required className={inputClass} value={sendQcForm.qc_submission_date} onChange={(e) => setSendQcForm({ ...sendQcForm, qc_submission_date: e.target.value })} />
                  </Field>
                </div>
                <Field label="QC Remarks (optional)">
                  <input className={inputClass} placeholder="Instructions for QC inspector..." value={sendQcForm.qc_remarks} onChange={(e) => setSendQcForm({ ...sendQcForm, qc_remarks: e.target.value })} />
                </Field>
              </div>

              {/* Live Quantity Summary */}
              <div className="rounded-xl bg-[#F4F9F6] border border-[#CFE2DA] p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12.5px]">
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Good Produced</p><p className="font-bold text-[#17523F] mt-0.5 tabular-nums">{sendQcStats.goodNow} {unit}</p></div>
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Sending to QC</p><p className="font-bold text-[#174236] mt-0.5 tabular-nums">{sendQcStats.sending} {unit}</p></div>
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Prod Rejected</p><p className="font-bold text-red-600 mt-0.5 tabular-nums">{sendQcStats.rejected} {unit}</p></div>
                <div><p className="text-[10.5px] font-bold uppercase text-slate-500">Remaining WO Qty</p><p className="font-extrabold text-amber-700 mt-0.5 tabular-nums">{sendQcStats.remainingAfterProd} {unit}</p></div>
              </div>

              {(() => {
                const actualNow = Number(sendQcForm.actual_produced_qty || 0);
                const overProd = actualNow > sendQcStats.remainingProd + 0.001;
                const badRej = sendQcStats.rejected < 0 || sendQcStats.rejected > actualNow + 0.001;
                const overQc = sendQcStats.sending > sendQcStats.goodNow + 0.001;
                const invalidSend = actualNow <= 0 || overProd || badRej || sendQcStats.sending <= 0 || overQc;
                return (
                  <div className="space-y-2 pt-2 border-t border-[#E6ECE9]">
                    {overProd && (
                      <p className="text-[12px] font-semibold text-red-600">
                        Actual produced ({actualNow} {unit}) exceeds remaining Work Order quantity ({sendQcStats.remainingProd} {unit}).
                      </p>
                    )}
                    {!overProd && badRej && (
                      <p className="text-[12px] font-semibold text-red-600">
                        Rejected quantity ({sendQcStats.rejected} {unit}) cannot exceed actual produced ({actualNow} {unit}).
                      </p>
                    )}
                    {!overProd && !badRej && overQc && (
                      <p className="text-[12px] font-semibold text-red-600">
                        Quantity sending to QC ({sendQcStats.sending} {unit}) cannot exceed good produced ({sendQcStats.goodNow} {unit}).
                      </p>
                    )}
                    <div className="flex justify-end gap-2.5">
                      <Button variant="secondary" type="button" disabled={sendQcSaving} onClick={() => setSendQcOpen(false)}>Cancel</Button>
                      <Button variant="accent" type="submit" disabled={sendQcSaving || sendQcStats.remainingProd <= 0 || invalidSend}>
                        {sendQcSaving ? 'Sending to QC...' : 'Confirm & Send to QC'}
                      </Button>
                    </div>
                  </div>
                );
              })()}
            </form>
          );
        })()}
      </Modal>
      {/* Approve Outbound QC Modal */}
      <Modal
        open={Boolean(approveQcItem)}
        onClose={() => !approveQcSaving && setApproveQcItem(null)}
        title={`Approve Outbound QC — ${approveQcItem ? shortId(approveQcItem.qc_id) : ''}`}
        subtitle="Verify inspected, passed, and rejected quantities before finalizing QC"
        width="max-w-lg"
      >
        {approveQcItem && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const maxInsp = Number(approveQcItem.inspected_qty || 0);
              const insp = Number(approveQcForm.inspected_qty || 0);
              const passed = Number(approveQcForm.passed_qty || 0);
              const rejected = Number(approveQcForm.rejected_qty || 0);
              if (insp <= 0 || insp > maxInsp + 0.001) {
                toast(`Inspected qty must be between 0 and ${maxInsp}.`, 'error');
                return;
              }
              if (passed < 0 || rejected < 0 || passed + rejected > insp + 0.001) {
                toast(`Passed (${passed}) + Rejected (${rejected}) cannot exceed Inspected qty (${insp}).`, 'error');
                return;
              }
              setApproveQcSaving(true);
              try {
                await api.post(`/qc-inspections/${approveQcItem.qc_id}/approve`, {
                  inspected_qty: insp,
                  passed_qty: passed,
                  rejected_qty: rejected,
                  remarks: approveQcForm.remarks.trim(),
                });
                toast('Outbound QC approved — moved to Packaging!');
                setApproveQcItem(null);
                await Promise.all([load(), loadRefs()]);
              } catch (err) {
                toast(err.message, 'error');
              } finally {
                setApproveQcSaving(false);
              }
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <Field label="Inspected Qty" required hint={`Max: ${approveQcItem.inspected_qty}`}>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max={Number(approveQcItem.inspected_qty || 0)}
                  required
                  className={`${inputClass} font-bold text-[#0F1E36]`}
                  value={approveQcForm.inspected_qty}
                  onChange={(e) => {
                    const val = e.target.value;
                    const insp = Number(val || 0);
                    const rej = Number(approveQcForm.rejected_qty || 0);
                    setApproveQcForm((prev) => ({
                      ...prev,
                      inspected_qty: val,
                      passed_qty: String(Math.max(0, Number((insp - rej).toFixed(3)))),
                    }));
                  }}
                />
              </Field>
              <Field label="Passed Qty" required hint={`Max: ${approveQcForm.inspected_qty || 0}`}>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  max={Number(approveQcForm.inspected_qty || 0)}
                  required
                  className={`${inputClass} font-bold text-[#17523F]`}
                  value={approveQcForm.passed_qty}
                  onChange={(e) => {
                    const val = e.target.value;
                    const insp = Number(approveQcForm.inspected_qty || 0);
                    const p = Number(val || 0);
                    setApproveQcForm((prev) => ({
                      ...prev,
                      passed_qty: val,
                      rejected_qty: String(Math.max(0, Number((insp - p).toFixed(3)))),
                    }));
                  }}
                />
              </Field>
              <Field label="Rejected Qty" required hint={`Max: ${approveQcForm.inspected_qty || 0}`}>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  max={Number(approveQcForm.inspected_qty || 0)}
                  required
                  className={`${inputClass} font-bold text-red-600`}
                  value={approveQcForm.rejected_qty}
                  onChange={(e) => {
                    const val = e.target.value;
                    const insp = Number(approveQcForm.inspected_qty || 0);
                    const r = Number(val || 0);
                    setApproveQcForm((prev) => ({
                      ...prev,
                      rejected_qty: val,
                      passed_qty: String(Math.max(0, Number((insp - r).toFixed(3)))),
                    }));
                  }}
                />
              </Field>
            </div>
            <Field label="Remarks">
              <textarea
                rows={2}
                className={inputClass}
                placeholder="QC inspection findings or rejection reason..."
                value={approveQcForm.remarks}
                onChange={(e) => setApproveQcForm({ ...approveQcForm, remarks: e.target.value })}
              />
            </Field>
            {(() => {
              const maxInsp = Number(approveQcItem.inspected_qty || 0);
              const insp = Number(approveQcForm.inspected_qty || 0);
              const pass = Number(approveQcForm.passed_qty || 0);
              const rej = Number(approveQcForm.rejected_qty || 0);
              const invalidApprove =
                insp <= 0 ||
                (maxInsp > 0 && insp > maxInsp + 0.001) ||
                pass < 0 ||
                rej < 0 ||
                Math.abs(pass + rej - insp) > 0.001;
              return (
                <div className="space-y-2 pt-2 border-t border-[#E6ECE9]">
                  {maxInsp > 0 && insp > maxInsp + 0.001 && (
                    <p className="text-[12px] font-semibold text-red-600">
                      Inspected qty ({insp}) cannot exceed submitted quantity ({maxInsp}).
                    </p>
                  )}
                  {!(maxInsp > 0 && insp > maxInsp + 0.001) && insp > 0 && Math.abs(pass + rej - insp) > 0.001 && (
                    <p className="text-[12px] font-semibold text-red-600">
                      Passed ({pass}) + Rejected ({rej}) must equal Inspected qty ({insp}).
                    </p>
                  )}
                  <div className="flex justify-end gap-2.5">
                    <Button variant="secondary" type="button" disabled={approveQcSaving} onClick={() => setApproveQcItem(null)}>Cancel</Button>
                    <Button variant="accent" type="submit" disabled={approveQcSaving || invalidApprove}>
                      {approveQcSaving ? 'Approving...' : 'Approve QC'}
                    </Button>
                  </div>
                </div>
              );
            })()}
          </form>
        )}
      </Modal>
    </div>
  );
}
