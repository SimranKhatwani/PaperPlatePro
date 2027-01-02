/**
 * @file Live-synced ERP Header Notification Bell with Mark-All-Read support.
 * Aggregates real branch-aware alerts & activity from existing endpoints (zero extra DB collections):
 *  - Low / out-of-stock raw materials (auto-removed once stock is updated)
 *  - Active Sales Order FG & Raw Material shortages (auto-removed once stock is present)
 *  - Overdue / Due Today / Due Tomorrow alerts (Sales Orders, Purchase Orders, Work Orders)
 *  - Recent important activity (Purchases, GRNs, Sales Orders, Invoices, QC, Work Orders)
 *  - Instant refresh via global `paperflow:data-changed` event emitted after any write mutation
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  Factory,
  FileText,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { extractItems } from './LiveTable.jsx';
import { convertUnitQty, effectiveConsumptionPerPiece } from '../../utils/yieldCalculator.js';
import { formatINR } from '../../utils/calculations.js';

const READ_STORAGE_KEY = 'paperflow_notif_read_ids';
const DISMISSED_NOTIF_KEY = 'paperflow_notif_dismissed_ids';
const PREV_SHORTAGES_KEY = 'paperflow_prev_rm_shortages';
const RESTOCKED_NOTIFS_KEY = 'paperflow_restocked_notifs';
const PREV_FG_STOCK_KEY = 'paperflow_prev_fg_stock';
const FG_ADDED_NOTIFS_KEY = 'paperflow_fg_added_notifs';
const RECENT_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const RESTOCKED_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const pushStoredEventNotif = (entry) => {
  const existing = loadJsonStorage(FG_ADDED_NOTIFS_KEY, []).filter(
    (n) => Date.now() - (n.createdAt || 0) <= RESTOCKED_TTL_MS
  );
  existing.unshift({ ...entry, createdAt: Date.now() });
  saveJsonStorage(FG_ADDED_NOTIFS_KEY, existing.slice(0, 15));
};

const loadJsonStorage = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const saveJsonStorage = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* ignore */ }
};

const loadReadIds = () => new Set(loadJsonStorage(READ_STORAGE_KEY, []));
const loadDismissedNotifIds = () => new Set(loadJsonStorage(DISMISSED_NOTIF_KEY, []));

const getDayDiffFromToday = (dateVal) => {
  if (!dateVal) return null;
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / (24 * 60 * 60 * 1000));
};

const formatRelative = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  const diffMs = Date.now() - d.getTime();
  if (diffMs < 0) return 'Today';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
};

const isRecent = (dateVal) => {
  if (!dateVal) return false;
  const t = new Date(dateVal).getTime();
  return Number.isFinite(t) && Date.now() - t <= RECENT_DAYS_MS;
};

export function NotificationBell({ onNavigate }) {
  const { activeBranchId, can } = useAuth();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('ALL'); // ALL | ALERTS | ACTIVITY
  const [loading, setLoading] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [readIds, setReadIds] = useState(loadReadIds);
  const [dismissedIds, setDismissedIds] = useState(loadDismissedNotifIds);
  const [lastUpdated, setLastUpdated] = useState(null);
  const wrapRef = useRef(null);

  const loadNotifications = useCallback(async ({ force = false } = {}) => {
    setLoading(true);
    try {
      const branchParam = activeBranchId || undefined;
      const reqOpts = (params) => ({ params, skipCache: force });
      const [rmRes, fgRes, soRes, poRes, grnRes, invRes, qcRes, woRes] = await Promise.all([
        (can('raw_materials:read') || can('inventory:view') || can('sales_orders:read') || can('masters:read') || can('dashboard:view'))
          ? api.get('/raw-materials', reqOpts({ branch_id: branchParam, limit: 100 })).catch(() => null)
          : null,
        (can('finished_goods:read') || can('sales_orders:read'))
          ? api.get('/finished-goods', reqOpts({ branch_id: branchParam, limit: 100 })).catch(() => null)
          : null,
        (can('sales_orders:read') || can('sales_orders:approve'))
          ? api.get('/sales-orders', reqOpts({ branch_id: branchParam, limit: 100 })).catch(() => null)
          : null,
        (can('purchase_orders:read') || can('grn:read'))
          ? api.get('/purchase-orders', reqOpts({ branch_id: branchParam, limit: 30 })).catch(() => null)
          : null,
        (can('grn:read') || can('purchase_orders:read'))
          ? api.get('/grns', reqOpts({ branch_id: branchParam, limit: 20 })).catch(() => null)
          : null,
        (can('sales_invoices:read') || can('sales_orders:read'))
          ? api.get('/sales-invoices', reqOpts({ branch_id: branchParam, limit: 20 })).catch(() => null)
          : null,
        (can('qc:read') || can('qc:inspect'))
          ? api.get('/qc-inspections', reqOpts({ branch_id: branchParam, limit: 25 })).catch(() => null)
          : null,
        (can('work_orders:read') || can('production:read'))
          ? api.get('/work-orders', reqOpts({ branch_id: branchParam, limit: 30 })).catch(() => null)
          : null,
      ]);

      const materials = extractItems(rmRes);
      const products = extractItems(fgRes);
      const orders = extractItems(soRes);
      const pos = extractItems(poRes);
      const grns = extractItems(grnRes);
      const invoices = extractItems(invRes);
      const allQc = extractItems(qcRes);
      const wos = extractItems(woRes);
      const list = [];

      // 1. Low / out-of-stock active raw materials (automatically removed once stock > reorder)
      const lowItems = materials.filter((m) => {
        if (String(m.status || 'ACTIVE').toUpperCase() === 'INACTIVE') return false;
        const stock = Number(m.current_stock || 0);
        const reorder = Number(m.reorder_level || 0);
        return stock <= 0 || (reorder > 0 && stock <= reorder);
      });
      for (const m of lowItems.slice(0, 8)) {
        const stock = Number(m.current_stock || 0);
        const reorder = Number(m.reorder_level || 0);
        const isOut = stock <= 0;
        list.push({
          id: `stock-${m.material_id}-${stock}-${reorder}`,
          category: 'ALERTS',
          severity: isOut ? 'high' : 'medium',
          priority: isOut ? 1 : 2,
          title: isOut ? `Out of stock: ${m.material_name}` : `Low stock: ${m.material_name}`,
          detail: `Available: ${stock} ${m.unit || ''} · Reorder: ${reorder} ${m.unit || ''}`,
          targetPage: 'inventory',
          icon: AlertTriangle,
        });
      }

      // 2. Active Sales Order QC-approved Raw Material shortages + "Stock Now Available" transitions
      const activeOrders = orders.filter((o) => ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION'].includes(o.status));
      const activeOrderIds = new Set(activeOrders.map((o) => o.sales_order_id));
      const prevShortages = loadJsonStorage(PREV_SHORTAGES_KEY, {});
      const currentShortages = {};
      const storedRestocked = loadJsonStorage(RESTOCKED_NOTIFS_KEY, []).filter(
        (n) => Date.now() - (n.createdAt || 0) <= RESTOCKED_TTL_MS
      );

      for (const so of activeOrders) {
        for (const line of so.items_embedded || []) {
          const fg = products.find((p) => p.product_id === line.product_id);
          if (!fg || String(fg.status || 'ACTIVE').toUpperCase() === 'INACTIVE') continue;
          const stockUnit = String(fg?.base_unit || fg?.unit || 'PCS').toUpperCase();
          const lineUnit = String(line.unit || stockUnit).toUpperCase();
          const ppp = lineUnit === 'PCS' ? 1 : (Number(line.pieces_per_pack || fg?.pieces_per_pack || 1) || 1);
          const ordered = Number(line.ordered_qty || 0);
          const delivered = Number(line.delivered_qty || 0);
          const remaining = Math.max(0, Number((ordered - delivered).toFixed(3)));
          if (remaining <= 0) continue;

          const availFgBase = Math.max(0, Number(fg?.current_stock || 0));
          const availFg =
            stockUnit === 'PCS' && lineUnit !== 'PCS'
              ? Math.floor(availFgBase / ppp)
              : stockUnit !== 'PCS' && lineUnit === 'PCS'
                ? availFgBase * ppp
                : availFgBase;
          const prodReq = Math.max(0, Number((remaining - availFg).toFixed(3)));
          const prodPcs = lineUnit === 'PCS' ? prodReq : prodReq * ppp;

          const rmShorts = [];
          if (prodPcs > 0 && fg) {
            for (const b of fg.BOM_embedded || []) {
              const mat = materials.find((m) => m.material_id === b.material_id);
              const bomUnit = String(b.unit || mat?.unit || 'KG').toUpperCase();
              const matStockUnit = String(mat?.unit || bomUnit).toUpperCase();
              const availRm = Math.max(0, Number(mat?.current_stock || 0));
              const availInBom = convertUnitQty(availRm, matStockUnit, bomUnit) ?? 0;
              const req = prodPcs * effectiveConsumptionPerPiece(b.quantity_per_unit, b.wastage_percent);
              const rmShort = Math.max(0, Number((req - availInBom).toFixed(3)));
              if (rmShort > 0.001) {
                rmShorts.push(`${b.material_name || mat?.material_name || b.material_id}: -${rmShort} ${bomUnit}`);
              }
            }
          }

          const shortKey = `${so.sales_order_id}::${line.product_id}`;
          const prodName = line.product_name || fg?.product_name || line.product_id;

          // Trigger alert ONLY when QC-approved Raw Material stock is insufficient.
          // Once QC-approved RM stock covers the BOM requirement, this alert disappears instantly.
          if (rmShorts.length > 0) {
            currentShortages[shortKey] = {
              salesOrderId: so.sales_order_id,
              orderNumber: so.order_number,
              productName: prodName,
            };
            list.push({
              id: `so-short-${so.sales_order_id}-${line.product_id}-${rmShorts.join('|')}`,
              category: 'ALERTS',
              severity: 'high',
              priority: 1,
              title: `RM shortage: ${so.order_number} (${prodName})`,
              detail: `QC-approved RM short: ${rmShorts.join(', ')}`,
              targetPage: 'production',
              icon: AlertTriangle,
            });
          }
        }
      }

      // Detect previously-short orders where QC-approved RM stock is NOW available
      for (const [key, info] of Object.entries(prevShortages)) {
        if (!currentShortages[key] && activeOrderIds.has(info.salesOrderId)) {
          const alreadyRecent = storedRestocked.some(
            (n) => n.shortKey === key && Date.now() - (n.createdAt || 0) < 5 * 60 * 1000
          );
          if (!alreadyRecent) {
            storedRestocked.unshift({
              id: `rm-ready-${key}-${Date.now()}`,
              shortKey: key,
              orderNumber: info.orderNumber,
              productName: info.productName,
              createdAt: Date.now(),
            });
          }
        }
      }
      const trimmedRestocked = storedRestocked.slice(0, 10);
      saveJsonStorage(PREV_SHORTAGES_KEY, currentShortages);
      saveJsonStorage(RESTOCKED_NOTIFS_KEY, trimmedRestocked);

      // Push "Stock Available for Production" notifications into the bell
      for (const r of trimmedRestocked) {
        if (currentShortages[r.shortKey]) continue; // hide if short again
        list.push({
          id: r.id,
          category: 'ACTIVITY',
          severity: 'success',
          priority: 2,
          sortTime: r.createdAt,
          title: `Stock available: ${r.orderNumber} (${r.productName})`,
          detail: 'QC-approved raw material is now ready for production.',
          meta: formatRelative(r.createdAt),
          targetPage: 'production',
          icon: CheckCircle2,
        });
      }

      // 2b. Finished Goods Stock Added notifications (zero extra API calls)
      const prevFgStock = loadJsonStorage(PREV_FG_STOCK_KEY, null);
      const storedFgAdded = loadJsonStorage(FG_ADDED_NOTIFS_KEY, []).filter(
        (n) => Date.now() - (n.createdAt || 0) <= RESTOCKED_TTL_MS
      );
      const nextFgStock = {};
      for (const fg of products) {
        const pid = fg.product_id;
        if (!pid) continue;
        const curr = Math.max(0, Number(fg.current_stock || 0));
        nextFgStock[pid] = curr;
        if (prevFgStock && Object.prototype.hasOwnProperty.call(prevFgStock, pid)) {
          const prev = Math.max(0, Number(prevFgStock[pid] || 0));
          const delta = Number((curr - prev).toFixed(3));
          if (delta > 0.001) {
            const unit = String(fg.base_unit || fg.unit || 'PCS').toUpperCase();
            storedFgAdded.unshift({
              id: `fg-added-${pid}-${curr}-${Date.now()}`,
              productName: fg.product_name || pid,
              delta,
              total: curr,
              unit,
              createdAt: Date.now(),
            });
          }
        }
      }
      const trimmedFgAdded = storedFgAdded.slice(0, 10);
      if (products.length > 0) {
        saveJsonStorage(PREV_FG_STOCK_KEY, nextFgStock);
      }
      saveJsonStorage(FG_ADDED_NOTIFS_KEY, trimmedFgAdded);

      for (const item of trimmedFgAdded) {
        list.push({
          id: item.id,
          category: 'ACTIVITY',
          severity: item.severity || 'success',
          priority: 2,
          sortTime: item.createdAt,
          title: item.title || `Finished stock added: ${item.productName}`,
          detail: item.detail || `+${item.delta} ${item.unit} added (Total: ${item.total} ${item.unit})`,
          meta: formatRelative(item.createdAt),
          targetPage: item.targetPage || 'inventory',
          icon: PackageCheck,
        });
      }

      // 3. Overdue / Due Today / Due Tomorrow — Sales Order Deliveries
      for (const so of orders) {
        if (['DELIVERED', 'CANCELLED'].includes(so.status)) continue;
        const diff = getDayDiffFromToday(so.expected_delivery_date);
        if (diff === null || diff > 1) continue;
        const label = diff < 0 ? `Overdue by ${Math.abs(diff)}d` : diff === 0 ? 'Due today' : 'Due tomorrow';
        list.push({
          id: `so-due-${so.sales_order_id}-${diff}`,
          category: 'ALERTS',
          severity: diff <= 0 ? 'high' : 'medium',
          priority: diff < 0 ? 1 : diff === 0 ? 2 : 3,
          title: `Delivery ${label.toLowerCase()}: ${so.order_number}`,
          detail: `Expected delivery ${new Date(so.expected_delivery_date).toLocaleDateString('en-IN')} · ${so.status}`,
          meta: label,
          targetPage: 'sales',
          icon: Truck,
        });
      }

      // 4. Overdue / Due Today — Purchase Order Deliveries
      for (const po of pos) {
        if (['RECEIVED', 'CANCELLED'].includes(po.status)) continue;
        const diff = getDayDiffFromToday(po.expected_delivery_date);
        if (diff === null || diff > 1) continue;
        const label = diff < 0 ? `Overdue by ${Math.abs(diff)}d` : diff === 0 ? 'Due today' : 'Due tomorrow';
        list.push({
          id: `po-due-${po.po_id || po.po_number}-${diff}`,
          category: 'ALERTS',
          severity: diff <= 0 ? 'high' : 'medium',
          priority: diff < 0 ? 1 : 2,
          title: `PO delivery ${label.toLowerCase()}: ${po.po_number}`,
          detail: `Expected ${new Date(po.expected_delivery_date).toLocaleDateString('en-IN')} · ${po.status}`,
          meta: label,
          targetPage: 'purchase',
          icon: CalendarClock,
        });
      }

      // 5. Overdue / Due Today — Work Orders
      for (const wo of wos) {
        if (['COMPLETED', 'CANCELLED'].includes(wo.status)) continue;
        const diff = getDayDiffFromToday(wo.target_completion_date);
        if (diff === null || diff > 1) continue;
        const label = diff < 0 ? `Overdue by ${Math.abs(diff)}d` : diff === 0 ? 'Due today' : 'Due tomorrow';
        list.push({
          id: `wo-due-${wo.work_order_id || wo.work_order_number}-${diff}`,
          category: 'ALERTS',
          severity: diff <= 0 ? 'high' : 'medium',
          priority: diff < 0 ? 1 : 2,
          title: `Work Order ${label.toLowerCase()}: ${wo.work_order_number}`,
          detail: `Target ${new Date(wo.target_completion_date).toLocaleDateString('en-IN')} · ${wo.status}`,
          meta: label,
          targetPage: 'production',
          icon: Factory,
        });
      }

      // 6. Actionable Queues (Pending Approvals, QC, WOs)
      const draftOrders = orders.filter((o) => o.status === 'DRAFT');
      if (draftOrders.length > 0) {
        list.push({
          id: `pending-so-approvals-${draftOrders.length}`,
          category: 'ACTIVITY',
          severity: 'info',
          priority: 4,
          title: `${draftOrders.length} Sales Order${draftOrders.length === 1 ? '' : 's'} pending approval`,
          detail: draftOrders.slice(0, 2).map((o) => o.order_number).filter(Boolean).join(', '),
          targetPage: 'approvals',
          icon: CheckSquare,
        });
      }

      const pendingQc = allQc.filter((q) => q.status === 'PENDING');
      if (pendingQc.length > 0) {
        list.push({
          id: `pending-qc-${pendingQc.length}`,
          category: 'ACTIVITY',
          severity: 'medium',
          priority: 4,
          title: `${pendingQc.length} QC inspection${pendingQc.length === 1 ? '' : 's'} pending`,
          detail: 'Review inbound GRN or outbound production QC.',
          targetPage: 'qc',
          icon: ShieldCheck,
        });
      }

      const pendingWos = wos.filter((w) => w.status === 'PENDING');
      if (pendingWos.length > 0) {
        list.push({
          id: `pending-wo-${pendingWos.length}`,
          category: 'ACTIVITY',
          severity: 'info',
          priority: 4,
          title: `${pendingWos.length} Work Order${pendingWos.length === 1 ? '' : 's'} pending production`,
          detail: pendingWos.slice(0, 2).map((w) => w.work_order_number).filter(Boolean).join(', '),
          targetPage: 'production',
          icon: Factory,
        });
      }

      // 7. Recent Important Activity (last 7 days, newest first)
      const activityEvents = [];
      for (const po of pos.slice(0, 5)) {
        const ts = po.updated_at || po.po_date || po.created_at;
        if (!isRecent(ts)) continue;
        activityEvents.push({
          id: `act-po-${po.po_id || po.po_number}-${po.status}`,
          category: 'ACTIVITY',
          severity: 'info',
          priority: 5,
          sortTime: new Date(ts).getTime(),
          title: `Purchase Order: ${po.po_number}`,
          detail: `${formatINR(po.total_amount || 0)} · ${po.status}`,
          meta: formatRelative(ts),
          targetPage: 'purchase',
          icon: ShoppingCart,
        });
      }
      for (const g of grns.slice(0, 5)) {
        const ts = g.updated_at || g.received_date || g.created_at;
        if (!isRecent(ts)) continue;
        activityEvents.push({
          id: `act-grn-${g.grn_id || g.grn_number}-${g.status}`,
          category: 'ACTIVITY',
          severity: g.status === 'APPROVED' ? 'success' : 'info',
          priority: 5,
          sortTime: new Date(ts).getTime(),
          title: `GRN ${g.grn_number}`,
          detail: `Bill ${g.supplier_bill_number || '—'} · ${formatINR(g.bill_amount || 0)} · ${g.status}`,
          meta: formatRelative(ts),
          targetPage: 'purchase',
          icon: PackageCheck,
        });
      }
      for (const inv of invoices.slice(0, 5)) {
        const ts = inv.updated_at || inv.invoice_date || inv.created_at;
        if (!isRecent(ts)) continue;
        activityEvents.push({
          id: `act-inv-${inv.invoice_id || inv.invoice_number}-${inv.status}`,
          category: 'ACTIVITY',
          severity: 'success',
          priority: 5,
          sortTime: new Date(ts).getTime(),
          title: `Invoice Generated: ${inv.invoice_number}`,
          detail: `${formatINR(inv.grand_total || 0)} · ${inv.status}`,
          meta: formatRelative(ts),
          targetPage: 'sales',
          icon: FileText,
        });
      }
      for (const so of orders.slice(0, 5)) {
        const ts = so.updated_at || so.order_date || so.created_at;
        if (!isRecent(ts) || so.status === 'DRAFT') continue;
        activityEvents.push({
          id: `act-so-${so.sales_order_id}-${so.status}`,
          category: 'ACTIVITY',
          severity: so.status === 'DELIVERED' || so.status === 'FINISHED' ? 'success' : 'info',
          priority: 5,
          sortTime: new Date(ts).getTime(),
          title: `Sales Order: ${so.order_number}`,
          detail: `${formatINR(so.total_amount || 0)} · ${so.status}`,
          meta: formatRelative(ts),
          targetPage: 'sales',
          icon: Truck,
        });
      }

      activityEvents.sort((a, b) => (b.sortTime || 0) - (a.sortTime || 0));
      list.push(...activityEvents.slice(0, 12));

      list.sort((a, b) => (a.priority || 9) - (b.priority || 9) || (b.sortTime || 0) - (a.sortTime || 0));
      setAlerts(list);
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, can]);

  useEffect(() => {
    // Defer initial background bell fetch so the active module loads first without competing requests
    const initTimer = setTimeout(() => loadNotifications(), 800);
    const timer = setInterval(() => loadNotifications(), 120000);
    const onDataChanged = () => loadNotifications({ force: true });
    const onMutation = (e) => {
      const { method, path, payload } = e.detail || {};
      const p = String(path || '');
      const d = payload?.data || payload || {};
      let event = null;

      if (method === 'POST' && p.startsWith('/packaging')) {
        const qty = d.packaging?.packed_qty || d.packed_qty || '';
        event = {
          id: `evt-pkg-${Date.now()}`,
          title: 'Finished stock added (Packaging)',
          detail: qty ? `${qty} packed and moved to Finished Goods stock.` : 'New packed stock added to Finished Goods.',
          targetPage: 'inventory',
        };
      } else if (method === 'POST' && (p.includes('/inventory/adjust') || p.includes('/inventory/transfer') || p.includes('/stock-adjustments'))) {
        const qty = d.quantity ?? d.quantity_in ?? d.quantity_out ?? d.adjusted_qty ?? d.delta ?? '';
        const itemType = String(d.item_type || '').toUpperCase() === 'FINISHED_GOOD' ? 'Finished Good' : 'Stock';
        event = {
          id: `evt-adj-${Date.now()}`,
          title: p.includes('/inventory/transfer') ? 'Stock transferred' : `${itemType} updated`,
          detail: qty !== '' ? `Stock ledger updated (Qty: ${qty}).` : 'Stock balance updated in Stock Ledger.',
          targetPage: 'inventory',
        };
      } else if (method === 'POST' && p.startsWith('/grns') && !p.includes('/attachment')) {
        const num = d.grn?.grn_number || d.grn_number || '';
        event = {
          id: `evt-grn-${Date.now()}`,
          title: num ? `GRN received: ${num}` : 'New GRN received',
          detail: 'Material receipt recorded and queued for QC.',
          targetPage: 'purchase',
        };
      } else if ((method === 'POST' || method === 'PUT') && p.startsWith('/qc-inspections')) {
        const status = d.inspection?.status || d.status || '';
        event = {
          id: `evt-qc-${Date.now()}`,
          title: status ? `QC updated: ${status}` : 'QC inspection saved',
          detail: 'Stock / workflow status synced.',
          targetPage: 'qc',
        };
      } else if (method === 'POST' && p.startsWith('/purchase-orders')) {
        const num = d.po_number || d.purchase_order?.po_number || '';
        event = {
          id: `evt-po-${Date.now()}`,
          title: num ? `Purchase Order created: ${num}` : 'New Purchase Order created',
          detail: 'Purchase workflow updated.',
          targetPage: 'purchase',
        };
      } else if (method === 'POST' && p.startsWith('/sales-invoices')) {
        const num = d.invoice_number || d.invoice?.invoice_number || '';
        event = {
          id: `evt-inv-${Date.now()}`,
          title: num ? `Invoice generated: ${num}` : 'New Tax Invoice generated',
          detail: 'Ready for print or dispatch.',
          targetPage: 'sales',
        };
      } else if (method === 'POST' && p.startsWith('/dispatches')) {
        event = {
          id: `evt-disp-${Date.now()}`,
          title: 'Dispatch recorded',
          detail: 'Finished goods dispatched to customer.',
          targetPage: 'sales',
        };
      }

      if (event) {
        pushStoredEventNotif(event);
        setAlerts((prev) => [
          {
            id: event.id,
            category: 'ACTIVITY',
            severity: 'success',
            priority: 2,
            sortTime: Date.now(),
            title: event.title,
            detail: event.detail,
            meta: 'Just now',
            targetPage: event.targetPage,
            icon: PackageCheck,
          },
          ...prev,
        ]);
      }
    };
    window.addEventListener('paperflow:data-changed', onDataChanged);
    window.addEventListener('paperflow:mutation', onMutation);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
      window.removeEventListener('paperflow:data-changed', onDataChanged);
      window.removeEventListener('paperflow:mutation', onMutation);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const visibleAlerts = useMemo(
    () => alerts.filter((a) => !dismissedIds.has(a.id)),
    [alerts, dismissedIds]
  );
  const unreadCount = useMemo(
    () => visibleAlerts.filter((a) => !readIds.has(a.id)).length,
    [visibleAlerts, readIds]
  );
  const alertCount = useMemo(() => visibleAlerts.filter((a) => a.category === 'ALERTS').length, [visibleAlerts]);
  const activityCount = useMemo(() => visibleAlerts.filter((a) => a.category === 'ACTIVITY').length, [visibleAlerts]);
  const filteredAlerts = useMemo(
    () => (filter === 'ALL' ? visibleAlerts : visibleAlerts.filter((a) => a.category === filter)),
    [visibleAlerts, filter]
  );

  const dismissOne = (id) => {
    if (!id) return;
    const next = new Set(dismissedIds);
    next.add(id);
    setDismissedIds(next);
    saveJsonStorage(DISMISSED_NOTIF_KEY, Array.from(next));
  };

  const markOneRead = (id) => {
    if (!id || readIds.has(id)) return;
    const next = new Set(readIds);
    next.add(id);
    setReadIds(next);
    try {
      localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(Array.from(next)));
    } catch { /* ignore */ }
  };

  const markAllRead = () => {
    const next = new Set(readIds);
    for (const a of alerts) next.add(a.id);
    setReadIds(next);
    try {
      localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(Array.from(next)));
    } catch { /* ignore */ }
  };

  const badgeTone = {
    high: 'bg-red-50 text-red-600 border-red-200',
    medium: 'bg-amber-50 text-amber-700 border-amber-200',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    info: 'bg-[#EEF6F3] text-[#174236] border-[#C0E1D2]',
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications({ force: true });
        }}
        aria-label="Notifications"
        title="Notifications"
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#F4F8F6] hover:bg-[#E7F0EC] border border-[#D4E0DA] text-[#174236] transition-colors cursor-pointer"
      >
        <Bell className="w-[18px] h-[18px]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-xs ring-2 ring-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed left-3 right-3 top-[66px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[410px] bg-white border border-[#DCE5E1] rounded-xl shadow-xl overflow-hidden z-50">
          <div className="px-4 py-3 bg-[#F8FBFA] border-b border-[#DCE5E1] flex items-center justify-between gap-2">
            <div>
              <p className="text-[13.5px] font-extrabold text-[#0F1E36]">Notifications</p>
              <p className="text-[11px] text-slate-500">
                {lastUpdated ? `Synced ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Syncing live updates...'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 h-[26px] px-2 rounded-md bg-[#EEF6F3] border border-[#C0E1D2] text-[11px] font-bold text-[#174236] hover:bg-[#DFEFE8] cursor-pointer"
                >
                  <CheckCheck className="w-3 h-3" /> Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => loadNotifications({ force: true })}
                disabled={loading}
                className="inline-flex items-center gap-1 h-[26px] px-2 rounded-md bg-white border border-[#D4DFDA] text-[11px] font-semibold text-[#174236] hover:bg-[#EEF4F1] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
          </div>

          <div className="px-3 py-2 border-b border-[#EDF2F0] flex items-center gap-1.5">
            {[
              { id: 'ALL', label: `All (${visibleAlerts.length})` },
              { id: 'ALERTS', label: `Alerts (${alertCount})` },
              { id: 'ACTIVITY', label: `Activity (${activityCount})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  filter === t.id
                    ? 'bg-[#174236] text-white'
                    : 'bg-[#F4F8F6] text-slate-600 hover:bg-[#E7F0EC]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#EDF2F0]">
            {filteredAlerts.length === 0 ? (
              <div className="py-10 px-4 text-center">
                <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 stroke-[1.75]" />
                <p className="text-[13px] font-bold text-[#0F1E36] mt-2">All caught up</p>
                <p className="text-[11.5px] text-slate-500">No low stock, overdue deliveries, or new activity.</p>
              </div>
            ) : (
              filteredAlerts.map((a) => {
                const Icon = a.icon;
                const isRead = readIds.has(a.id);
                return (
                  <div
                    key={a.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      markOneRead(a.id);
                      setOpen(false);
                      if (onNavigate) onNavigate(a.targetPage);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        markOneRead(a.id);
                        setOpen(false);
                        if (onNavigate) onNavigate(a.targetPage);
                      }
                    }}
                    className={`w-full text-left px-4 py-3 hover:bg-[#F7FAF9] transition-colors flex items-start gap-3 cursor-pointer ${isRead ? 'opacity-60' : ''}`}
                  >
                    <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${badgeTone[a.severity] || badgeTone.info}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12.5px] font-bold text-[#0F1E36] truncate">{a.title}</p>
                        {a.meta && <span className="text-[10.5px] font-semibold text-slate-400 shrink-0">{a.meta}</span>}
                      </div>
                      {a.detail && <p className="text-[11.5px] text-slate-500 mt-0.5 truncate">{a.detail}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 mt-1">
                      {!isRead && <span className="w-2 h-2 rounded-full bg-red-600" />}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          dismissOne(a.id);
                        }}
                        title="Remove notification"
                        aria-label="Remove notification"
                        className="w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
