/**
 * @file Live-synced ERP Header Notification Bell with Mark-All-Read support.
 * Aggregates real branch-aware alerts from existing endpoints (zero extra DB collections):
 *  - Low / out-of-stock raw materials
 *  - Active Sales Order stock & raw material shortages (auto-removed once stock is present!)
 *  - Pending Sales Order approvals
 *  - Pending Inbound / Outbound QC inspections
 *  - Pending Production work orders
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  Factory,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { extractItems } from './LiveTable.jsx';
import { convertUnitQty, effectiveConsumptionPerPiece } from '../../utils/yieldCalculator.js';

const READ_STORAGE_KEY = 'paperflow_notif_read_ids';

const loadReadIds = () => {
  try {
    const raw = localStorage.getItem(READ_STORAGE_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
};

export function NotificationBell({ onNavigate }) {
  const { activeBranchId, can } = useAuth();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('ALL'); // ALL | STOCK | UPDATES
  const [loading, setLoading] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [readIds, setReadIds] = useState(loadReadIds);
  const [lastUpdated, setLastUpdated] = useState(null);
  const wrapRef = useRef(null);

  const loadNotifications = useCallback(async ({ force = false } = {}) => {
    setLoading(true);
    try {
      const branchParam = activeBranchId || undefined;
      const [rmRes, fgRes, soRes, qcRes, woRes] = await Promise.all([
        (can('raw_materials:read') || can('inventory:view'))
          ? api.get('/raw-materials', { params: { branch_id: branchParam, limit: 100 }, skipCache: force }).catch(() => null)
          : null,
        (can('finished_goods:read') || can('sales_orders:read'))
          ? api.get('/finished-goods', { params: { branch_id: branchParam, limit: 100 }, skipCache: force }).catch(() => null)
          : null,
        (can('sales_orders:read') || can('sales_orders:approve'))
          ? api.get('/sales-orders', { params: { branch_id: branchParam, limit: 100 }, skipCache: force }).catch(() => null)
          : null,
        (can('qc:read') || can('qc:inspect'))
          ? api.get('/qc-inspections', { params: { branch_id: branchParam, status: 'PENDING', limit: 20 }, skipCache: force }).catch(() => null)
          : null,
        (can('work_orders:read') || can('production:read'))
          ? api.get('/work-orders', { params: { branch_id: branchParam, status: 'PENDING', limit: 20 }, skipCache: force }).catch(() => null)
          : null,
      ]);

      const materials = extractItems(rmRes);
      const products = extractItems(fgRes);
      const orders = extractItems(soRes);
      const pendingQc = extractItems(qcRes);
      const pendingWos = extractItems(woRes);
      const list = [];

      // 1. Low / out-of-stock raw materials (automatically disappears once stock > reorder)
      const lowItems = materials.filter((m) => m.is_low_stock || Number(m.current_stock || 0) <= 0);
      for (const m of lowItems.slice(0, 8)) {
        const stock = Number(m.current_stock || 0);
        const isOut = stock <= 0;
        list.push({
          id: `stock-${m.material_id}-${stock}`,
          category: 'STOCK',
          severity: isOut ? 'high' : 'medium',
          title: isOut ? `Out of stock: ${m.material_name}` : `Low stock: ${m.material_name}`,
          detail: `Available: ${stock} ${m.unit || ''} · Reorder: ${m.reorder_level ?? 0} ${m.unit || ''}`,
          targetPage: 'inventory',
          icon: AlertTriangle,
        });
      }

      // 2. Active Sales Order stock & raw material shortages (auto-removed once stock is present!)
      const activeOrders = orders.filter((o) => ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION'].includes(o.status));
      for (const so of activeOrders) {
        for (const line of so.items_embedded || []) {
          const fg = products.find((p) => p.product_id === line.product_id);
          const masterUnit = String(fg?.selling_unit || fg?.unit || line.unit || 'PCS').toUpperCase();
          const lineUnit = String(line.unit || masterUnit).toUpperCase();
          const ppp = Number(line.pieces_per_pack || fg?.pieces_per_pack || 1) || 1;
          const ordered = Number(line.ordered_qty || 0);
          const availFgBase = Math.max(0, Number(fg?.current_stock || 0));
          const availFg =
            masterUnit === 'PCS' && lineUnit !== 'PCS'
              ? Math.floor(availFgBase / ppp)
              : masterUnit !== 'PCS' && lineUnit === 'PCS'
                ? availFgBase * ppp
                : availFgBase;
          const prodReq = Math.max(0, Number((ordered - availFg).toFixed(3)));
          const prodPcs = lineUnit === 'PCS' ? prodReq : prodReq * ppp;

          const rmShorts = [];
          if (prodPcs > 0 && fg) {
            for (const b of fg.BOM_embedded || []) {
              const mat = materials.find((m) => m.material_id === b.material_id);
              const bomUnit = String(b.unit || mat?.unit || 'KG').toUpperCase();
              const stockUnit = String(mat?.unit || bomUnit).toUpperCase();
              const availRm = Math.max(0, Number(mat?.current_stock || 0));
              const availInBom = convertUnitQty(availRm, stockUnit, bomUnit) ?? 0;
              const req = prodPcs * effectiveConsumptionPerPiece(b.quantity_per_unit, b.wastage_percent);
              const rmShort = Math.max(0, Number((req - availInBom).toFixed(3)));
              if (rmShort > 0.001) {
                rmShorts.push(`${b.material_name || mat?.material_name || b.material_id}: -${rmShort} ${bomUnit}`);
              }
            }
          }

          if (prodReq > 0 || rmShorts.length > 0) {
            list.push({
              id: `so-short-${so.sales_order_id}-${line.product_id}-${prodReq}-${rmShorts.length}`,
              category: 'STOCK',
              severity: 'high',
              title: `Stock shortage: ${so.order_number} (${line.product_name || fg?.product_name || line.product_id})`,
              detail: rmShorts.length > 0
                ? `RM short: ${rmShorts.join(', ')}`
                : `${prodReq} ${lineUnit} less in FG stock (${availFg} ${lineUnit} avail)`,
              targetPage: rmShorts.length > 0 ? 'production' : 'sales',
              icon: AlertTriangle,
            });
          }
        }
      }

      // 3. Pending Sales Order approvals
      const draftOrders = orders.filter((o) => o.status === 'DRAFT');
      if (draftOrders.length > 0) {
        list.push({
          id: `pending-so-approvals-${draftOrders.length}`,
          category: 'UPDATES',
          severity: 'info',
          title: `${draftOrders.length} Sales Order${draftOrders.length === 1 ? '' : 's'} pending approval`,
          detail: draftOrders.slice(0, 2).map((o) => o.order_number).filter(Boolean).join(', '),
          targetPage: 'approvals',
          icon: CheckSquare,
        });
      }

      // 4. Pending QC inspections
      if (pendingQc.length > 0) {
        list.push({
          id: `pending-qc-${pendingQc.length}`,
          category: 'UPDATES',
          severity: 'medium',
          title: `${pendingQc.length} QC inspection${pendingQc.length === 1 ? '' : 's'} pending`,
          detail: 'Review inbound GRN or outbound production QC.',
          targetPage: 'qc',
          icon: ShieldCheck,
        });
      }

      // 5. Pending Production Work Orders
      if (pendingWos.length > 0) {
        list.push({
          id: `pending-wo-${pendingWos.length}`,
          category: 'UPDATES',
          severity: 'info',
          title: `${pendingWos.length} Work Order${pendingWos.length === 1 ? '' : 's'} pending production`,
          detail: pendingWos.slice(0, 2).map((w) => w.work_order_number).filter(Boolean).join(', '),
          targetPage: 'production',
          icon: Factory,
        });
      }

      setAlerts(list);
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, can]);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(() => loadNotifications(), 60000);
    return () => clearInterval(timer);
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

  const unreadCount = useMemo(
    () => alerts.filter((a) => !readIds.has(a.id)).length,
    [alerts, readIds]
  );
  const stockCount = useMemo(() => alerts.filter((a) => a.category === 'STOCK').length, [alerts]);
  const filteredAlerts = useMemo(
    () => (filter === 'ALL' ? alerts : alerts.filter((a) => a.category === filter)),
    [alerts, filter]
  );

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
        <div className="absolute right-0 mt-2 w-[350px] sm:w-[390px] bg-white border border-[#DCE5E1] rounded-xl shadow-xl overflow-hidden z-50">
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
              { id: 'ALL', label: `All (${alerts.length})` },
              { id: 'STOCK', label: `Low Stock (${stockCount})` },
              { id: 'UPDATES', label: `Updates (${alerts.length - stockCount})` },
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

          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#EDF2F0]">
            {filteredAlerts.length === 0 ? (
              <div className="py-10 px-4 text-center">
                <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 stroke-[1.75]" />
                <p className="text-[13px] font-bold text-[#0F1E36] mt-2">All caught up</p>
                <p className="text-[11.5px] text-slate-500">No low stock or pending alerts right now.</p>
              </div>
            ) : (
              filteredAlerts.map((a) => {
                const Icon = a.icon;
                const isRead = readIds.has(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (onNavigate) onNavigate(a.targetPage);
                    }}
                    className={`w-full text-left px-4 py-3 hover:bg-[#F7FAF9] transition-colors flex items-start gap-3 cursor-pointer ${isRead ? 'opacity-60' : ''}`}
                  >
                    <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${badgeTone[a.severity]}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-bold text-[#0F1E36] truncate">{a.title}</p>
                      {a.detail && <p className="text-[11.5px] text-slate-500 mt-0.5 truncate">{a.detail}</p>}
                    </div>
                    {!isRead && <span className="w-2 h-2 rounded-full bg-red-600 shrink-0 mt-2" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
