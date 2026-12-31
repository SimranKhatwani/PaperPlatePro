/**
 * @file Persistent Dashboard "Pending Stock Shortages" alert table.
 * Live-calculated from existing Sales Orders, Finished Goods, and QC-passed Raw Material stock
 * (zero extra DB collections). Clicking any row navigates directly to Sales or Production.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { extractItems } from './LiveTable.jsx';
import { StatusText } from './Primitives.jsx';
import { convertUnitQty, effectiveConsumptionPerPiece } from '../../utils/yieldCalculator.js';

export function PendingShortagesCard({ onNavigate }) {
  const { activeBranchId, can } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!can('sales_orders:read') && !can('inventory:view')) return;
    setLoading(true);
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      const [soRes, fgRes, rmRes, cRes] = await Promise.all([
        api.get('/sales-orders', { params, skipCache: true }).catch(() => null),
        api.get('/finished-goods', { params, skipCache: true }).catch(() => null),
        api.get('/raw-materials', { params, skipCache: true }).catch(() => null),
        api.get('/customers', { params: { limit: 100 }, skipCache: true }).catch(() => null),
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
          const stockUnit = String(fg?.base_unit || fg?.unit || 'PCS').toUpperCase();
          const lineUnit = String(line.unit || fg?.selling_unit || stockUnit).toUpperCase();
          const ppp = Number(line.pieces_per_pack || fg?.pieces_per_pack || 1) || 1;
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

      setRows(shortages);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, can]);

  useEffect(() => {
    load();
    const onDataChanged = () => load();
    const onFocus = () => load();
    window.addEventListener('paperflow:data-changed', onDataChanged);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('paperflow:data-changed', onDataChanged);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  if (rows.length === 0) {
    return null;
  }

  return (
    <div className="bg-red-50/90 border border-red-300 rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(220,38,38,0.08)]">
      <div className="px-4 py-3 border-b border-red-200 bg-red-100/70 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          <h3 className="text-[13.5px] font-extrabold text-red-900">
            Low Stock Alert — {rows.length} Order{rows.length === 1 ? '' : 's'} Short
          </h3>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1 h-[26px] px-2.5 rounded-md bg-white border border-red-200 text-[11.5px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      <div className="divide-y divide-red-200/70">
        {rows.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onNavigate && onNavigate(r.targetPage)}
            className="w-full text-left px-4 py-2.5 hover:bg-red-100/50 transition-colors flex flex-wrap items-center justify-between gap-2 text-[12.5px] cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <span className="font-mono font-bold text-red-800 whitespace-nowrap">{r.orderNumber}</span>
              <span className="text-red-900 font-semibold">{r.product}</span>
              <span className="text-red-700/80 text-[12px]">({r.customer})</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-bold text-red-700 tabular-nums">
                {r.hasRmShortage ? `RM Short: ${r.rmShortage}` : `${r.prodReq} less in FG stock`}
              </span>
              <StatusText status={r.status} />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
