/**
 * @file Live-synced ERP Header Notification Bell.
 * Aggregates real branch-aware alerts from existing endpoints (zero extra DB collections):
 *  - Low stock raw materials
 *  - Pending Sales Order approvals
 *  - Pending Inbound / Outbound QC inspections
 *  - Pending Production work orders
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  CheckSquare,
  Factory,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { extractItems } from './LiveTable.jsx';

export function NotificationBell({ onNavigate }) {
  const { activeBranchId, can } = useAuth();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('ALL'); // ALL | STOCK | UPDATES
  const [loading, setLoading] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [lastUpdated, setLastUpdated] = useState(null);
  const wrapRef = useRef(null);

  const loadNotifications = useCallback(async ({ force = false } = {}) => {
    setLoading(true);
    try {
      const branchParam = activeBranchId || undefined;
      const tasks = [];

      if (can('raw_materials:read') || can('inventory:view')) {
        tasks.push(
          api
            .get('/raw-materials', { params: { branch_id: branchParam, limit: 100 }, skipCache: force })
            .then((res) => ({ kind: 'stock', items: extractItems(res) }))
            .catch(() => ({ kind: 'stock', items: [] }))
        );
      }
      if (can('sales_orders:read') || can('sales_orders:approve')) {
        tasks.push(
          api
            .get('/sales-orders', { params: { branch_id: branchParam, status: 'DRAFT', limit: 20 }, skipCache: force })
            .then((res) => ({ kind: 'approvals', items: extractItems(res) }))
            .catch(() => ({ kind: 'approvals', items: [] }))
        );
      }
      if (can('qc:read') || can('qc:inspect')) {
        tasks.push(
          api
            .get('/qc-inspections', { params: { branch_id: branchParam, status: 'PENDING', limit: 20 }, skipCache: force })
            .then((res) => ({ kind: 'qc', items: extractItems(res) }))
            .catch(() => ({ kind: 'qc', items: [] }))
        );
      }
      if (can('work_orders:read') || can('production:read')) {
        tasks.push(
          api
            .get('/work-orders', { params: { branch_id: branchParam, status: 'PENDING', limit: 20 }, skipCache: force })
            .then((res) => ({ kind: 'wo', items: extractItems(res) }))
            .catch(() => ({ kind: 'wo', items: [] }))
        );
      }

      const results = await Promise.all(tasks);
      const list = [];

      for (const r of results) {
        if (r.kind === 'stock') {
          const lowItems = r.items.filter((m) => m.is_low_stock || Number(m.current_stock || 0) <= 0);
          for (const m of lowItems.slice(0, 8)) {
            const stock = Number(m.current_stock || 0);
            const isOut = stock <= 0;
            list.push({
              id: `stock-${m.material_id}`,
              category: 'STOCK',
              severity: isOut ? 'high' : 'medium',
              title: isOut ? `Out of stock: ${m.material_name}` : `Low stock: ${m.material_name}`,
              detail: `Available: ${stock} ${m.unit || ''} · Reorder: ${m.reorder_level ?? 0} ${m.unit || ''}`,
              targetPage: 'inventory',
              icon: AlertTriangle,
            });
          }
        }
        if (r.kind === 'approvals' && r.items.length > 0) {
          list.push({
            id: 'pending-so-approvals',
            category: 'UPDATES',
            severity: 'info',
            title: `${r.items.length} Sales Order${r.items.length === 1 ? '' : 's'} pending approval`,
            detail: r.items.slice(0, 2).map((o) => o.order_number).filter(Boolean).join(', '),
            targetPage: 'approvals',
            icon: CheckSquare,
          });
        }
        if (r.kind === 'qc' && r.items.length > 0) {
          list.push({
            id: 'pending-qc',
            category: 'UPDATES',
            severity: 'medium',
            title: `${r.items.length} QC inspection${r.items.length === 1 ? '' : 's'} pending`,
            detail: 'Review inbound GRN or outbound production QC.',
            targetPage: 'qc',
            icon: ShieldCheck,
          });
        }
        if (r.kind === 'wo' && r.items.length > 0) {
          list.push({
            id: 'pending-wo',
            category: 'UPDATES',
            severity: 'info',
            title: `${r.items.length} Work Order${r.items.length === 1 ? '' : 's'} pending production`,
            detail: r.items.slice(0, 2).map((w) => w.work_order_number).filter(Boolean).join(', '),
            targetPage: 'production',
            icon: Factory,
          });
        }
      }

      setAlerts(list);
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, can]);

  // Initial load + branch sync + calm 60s background refresh (rate-limit friendly)
  useEffect(() => {
    loadNotifications();
    const timer = setInterval(() => loadNotifications(), 60000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  // Close on outside click or Escape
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

  const stockCount = useMemo(() => alerts.filter((a) => a.category === 'STOCK').length, [alerts]);
  const filteredAlerts = useMemo(
    () => (filter === 'ALL' ? alerts : alerts.filter((a) => a.category === filter)),
    [alerts, filter]
  );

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
        {alerts.length > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-xs ring-2 ring-white">
            {alerts.length > 99 ? '99+' : alerts.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[340px] sm:w-[370px] bg-white border border-[#DCE5E1] rounded-xl shadow-xl overflow-hidden z-50">
          <div className="px-4 py-3 bg-[#F8FBFA] border-b border-[#DCE5E1] flex items-center justify-between gap-2">
            <div>
              <p className="text-[13.5px] font-extrabold text-[#0F1E36]">Notifications</p>
              <p className="text-[11px] text-slate-500">
                {lastUpdated ? `Synced ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Syncing live updates...'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadNotifications({ force: true })}
              disabled={loading}
              className="inline-flex items-center gap-1 h-[26px] px-2 rounded-md bg-white border border-[#D4DFDA] text-[11px] font-semibold text-[#174236] hover:bg-[#EEF4F1] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>

          {/* Filter pills */}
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

          {/* Alert List */}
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
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (onNavigate) onNavigate(a.targetPage);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-[#F7FAF9] transition-colors flex items-start gap-3 cursor-pointer"
                  >
                    <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${badgeTone[a.severity]}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-bold text-[#0F1E36] truncate">{a.title}</p>
                      {a.detail && <p className="text-[11.5px] text-slate-500 mt-0.5 truncate">{a.detail}</p>}
                    </div>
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
