/**
 * @file Persistent Dashboard "Pending Stock Shortages" alert table.
 * Live-calculated from existing Sales Orders, Finished Goods, and QC-passed Raw Material stock
 * (zero extra DB collections). Clicking any row navigates directly to Sales or Production.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { extractItems } from './LiveTable.jsx';
import { StatusText } from './Primitives.jsx';
import { convertUnitQty, effectiveConsumptionPerPiece } from '../../utils/yieldCalculator.js';

const DISMISSED_ALERTS_KEY = 'paperflow_dismissed_stock_alerts';

const loadDismissedAlerts = () => {
  try {
    const raw = localStorage.getItem(DISMISSED_ALERTS_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
};

const saveDismissedAlerts = (set) => {
  try {
    localStorage.setItem(DISMISSED_ALERTS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* ignore */ }
};

export function PendingShortagesCard({ onNavigate }) {
  const { activeBranchId, can } = useAuth();
  const [rows, setRows] = useState([]);
  const [dismissedIds, setDismissedIds] = useState(loadDismissedAlerts);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!can('sales_orders:read') && !can('inventory:view')) return;
    setLoading(true);
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      const [soRes, fgRes, rmRes, cRes] = await Promise.all([
        api.get('/sales-orders', { params }).catch(() => null),
        api.get('/finished-goods', { params }).catch(() => null),
        api.get('/raw-materials', { params }).catch(() => null),
        api.get('/customers', { params: { limit: 100 } }).catch(() => null),
      ]);

      const orders = extractItems(soRes).filter((o) =>
        ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION'].includes(o.status)
      );
      const products = extractItems(fgRes);
      const materials = extractItems(rmRes);
      const customers = extractItems(cRes);

      const shortages = [];
      for (const so of orders) {
        const cust = customers.find((c) => c.customer_id === so.customer_id);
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
          const availBase = Math.max(0, Number(fg?.current_stock || 0));
          const availInLine =
            stockUnit === 'PCS' && lineUnit !== 'PCS'
              ? Math.floor(availBase / ppp)
              : stockUnit !== 'PCS' && lineUnit === 'PCS'
                ? availBase * ppp
                : availBase;
          const prodRequired = Math.max(0, Number((remaining - availInLine).toFixed(3)));
          const prodPcs = lineUnit === 'PCS' ? prodRequired : prodRequired * ppp;

          const rmShortTexts = [];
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
                rmShortTexts.push(`${b.material_name || mat?.material_name || b.material_id}: -${rmShort} ${bomUnit}`);
              }
            }
          }

          // Trigger Dashboard red alert ONLY when QC-approved Raw Material stock is insufficient.
          // Once QC-approved RM stock covers the BOM requirement, this alert disappears instantly.
          if (rmShortTexts.length > 0) {
            shortages.push({
              id: `${so.sales_order_id}-${line.product_id}`,
              dismissKey: `so-${so.sales_order_id}-${line.product_id}-${rmShortTexts.join('|')}`,
              orderNumber: so.order_number,
              customer: cust?.customer_name || so.customer_id,
              product: line.product_name || fg?.product_name || line.product_id,
              ordered: `${ordered} ${lineUnit}`,
              fgAvail: `${availInLine} ${lineUnit}`,
              prodReq: `${prodRequired} ${lineUnit}`,
              rmShortage: rmShortTexts.join(', '),
              hasRmShortage: true,
              status: so.status,
              targetPage: 'production',
            });
          }
        }
      }

      // 1. Active Low / Out-of-Stock Raw Materials (matches Inventory LOW alert)
      for (const m of materials) {
        if (String(m.status || 'ACTIVE').toUpperCase() === 'INACTIVE') continue;
        const stock = Number(m.current_stock || 0);
        const reorder = Number(m.reorder_level || 0);
        if (stock <= 0 || (reorder > 0 && stock <= reorder)) {
          const isOut = stock <= 0;
          shortages.push({
            id: `rm-low-${m.material_id}`,
            dismissKey: `rm-low-${m.material_id}-${stock}-${reorder}`,
            orderNumber: m.item_code || m.material_id,
            customer: isOut ? 'Out of stock' : `Reorder: ${reorder} ${m.unit || ''}`,
            product: m.material_name,
            ordered: '',
            fgAvail: '',
            prodReq: '',
            rmShortage: `${stock} ${m.unit || ''} available`,
            hasRmShortage: true,
            isRawMaterial: true,
            status: isOut ? 'OUT OF STOCK' : 'LOW',
            targetPage: 'inventory',
          });
        }
      }

      setRows(shortages);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, can]);

  useEffect(() => {
    load();
    const onDataChanged = () => load();
    window.addEventListener('paperflow:data-changed', onDataChanged);
    return () => {
      window.removeEventListener('paperflow:data-changed', onDataChanged);
    };
  }, [load]);

  const visibleRows = rows.filter((r) => !dismissedIds.has(r.dismissKey || r.id));

  const dismissOne = (key) => {
    const next = new Set(dismissedIds);
    next.add(key);
    setDismissedIds(next);
    saveDismissedAlerts(next);
  };

  const dismissAll = () => {
    const next = new Set(dismissedIds);
    for (const r of visibleRows) next.add(r.dismissKey || r.id);
    setDismissedIds(next);
    saveDismissedAlerts(next);
  };

  if (visibleRows.length === 0) {
    return null;
  }

  return (
    <div className="bg-red-50/90 border border-red-300 rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(220,38,38,0.08)]">
      <div className="px-4 py-3 border-b border-red-200 bg-red-100/70 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          <h3 className="text-[13.5px] font-extrabold text-red-900">
            Low Stock Alert — {visibleRows.length} Item{visibleRows.length === 1 ? '' : 's'} Need Attention
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1 h-[26px] px-2.5 rounded-md bg-white border border-red-200 text-[11.5px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={dismissAll}
            title="Dismiss alert banner"
            aria-label="Dismiss alert banner"
            className="inline-flex items-center justify-center w-[26px] h-[26px] rounded-md bg-white border border-red-200 text-red-700 hover:bg-red-100 hover:text-red-900 cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="divide-y divide-red-200/70">
        {visibleRows.map((r) => (
          <div
            key={r.id}
            role="button"
            tabIndex={0}
            onClick={() => onNavigate && onNavigate(r.targetPage)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate && onNavigate(r.targetPage);
              }
            }}
            className="w-full text-left px-4 py-2.5 hover:bg-red-100/50 transition-colors flex flex-wrap items-center justify-between gap-2 text-[12.5px] cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <span className="font-mono font-bold text-red-800 whitespace-nowrap">{r.orderNumber}</span>
              <span className="text-red-900 font-semibold">{r.product}</span>
              <span className="text-red-700/80 text-[12px]">({r.customer})</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-bold text-red-700 tabular-nums">
                {r.isRawMaterial
                  ? `Stock: ${r.rmShortage}`
                  : (r.hasRmShortage ? `RM Short: ${r.rmShortage}` : `${r.prodReq} less in FG stock`)}
              </span>
              <StatusText status={r.status} />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissOne(r.dismissKey || r.id);
                }}
                title="Dismiss this alert"
                aria-label="Dismiss this alert"
                className="inline-flex items-center justify-center w-6 h-6 rounded-md text-red-400 hover:text-red-700 hover:bg-red-200/60 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
