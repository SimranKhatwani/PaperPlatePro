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
        api.get('/sales-orders', { params }).catch(() => null),
        api.get('/finished-goods', { params }).catch(() => null),
        api.get('/raw-materials', { params }).catch(() => null),
        api.get('/customers', { params: { limit: 100 } }).catch(() => null),
      ]);

      const orders = extractItems(soRes).filter((o) =>
        ['CONFIRMED', 'IN_PRODUCTION'].includes(o.status)
      );
      const products = extractItems(fgRes);
      const materials = extractItems(rmRes);
      const customers = extractItems(cRes);

      const shortages = [];
      for (const so of orders) {
        const cust = customers.find((c) => c.customer_id === so.customer_id);
        for (const line of so.items_embedded || []) {
          const fg = products.find((p) => p.product_id === line.product_id);
          if (!fg) continue;
          const masterUnit = String(fg.selling_unit || fg.unit || 'PCS').toUpperCase();
          const lineUnit = String(line.unit || masterUnit).toUpperCase();
          const ppp = Number(line.pieces_per_pack || fg.pieces_per_pack || 1) || 1;
          const ordered = Number(line.ordered_qty || 0);
          const availBase = Math.max(0, Number(fg.current_stock || 0));
          const availInLine =
            masterUnit === 'PCS' && lineUnit !== 'PCS'
              ? Math.floor(availBase / ppp)
              : masterUnit !== 'PCS' && lineUnit === 'PCS'
                ? availBase * ppp
                : availBase;
          const prodRequired = Math.max(0, Number((ordered - availInLine).toFixed(3)));
          const prodPcs = lineUnit === 'PCS' ? prodRequired : prodRequired * ppp;

          const rmShortTexts = [];
          if (prodPcs > 0) {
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

          if (prodRequired > 0 || rmShortTexts.length > 0) {
            shortages.push({
              id: `${so.sales_order_id}-${line.product_id}`,
              orderNumber: so.order_number,
              customer: cust?.customer_name || so.customer_id,
              product: line.product_name || fg.product_name,
              ordered: `${ordered} ${lineUnit}`,
              fgAvail: `${availInLine} ${lineUnit}`,
              prodReq: `${prodRequired} ${lineUnit}`,
              rmShortage: rmShortTexts.length > 0 ? rmShortTexts.join(', ') : 'None',
              hasRmShortage: rmShortTexts.length > 0,
              status: so.status,
              targetPage: rmShortTexts.length > 0 ? 'production' : 'sales',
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
  }, [load]);

  return (
    <div className="bg-white border border-[#DCE5E1] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,30,54,0.03)]">
      <div className="px-5 py-3.5 border-b border-[#DCE5E1] bg-[#F8FBFA] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className={`w-4 h-4 ${rows.length > 0 ? 'text-red-600' : 'text-emerald-600'}`} />
          <h3 className="text-[14px] font-extrabold text-[#0F1E36]">Pending Stock Shortages</h3>
          {rows.length > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200 tabular-nums">
              {rows.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1 h-[28px] px-2.5 rounded-md bg-white border border-[#D4DFDA] text-[12px] font-semibold text-[#174236] hover:bg-[#EEF4F1] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="py-8 px-4 text-center">
          <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 stroke-[1.75]" />
          <p className="text-[13px] font-bold text-[#0F1E36] mt-1.5">No unresolved stock shortages</p>
          <p className="text-[12px] text-slate-500">All confirmed orders have sufficient finished goods and QC-passed raw materials.</p>
        </div>
      ) : (
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-[12.5px] border-collapse">
            <thead>
              <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 text-left whitespace-nowrap">Sales Order</th>
                <th className="py-2.5 px-3 text-left">Customer</th>
                <th className="py-2.5 px-3 text-left">Finished Good</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Ordered</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">FG Avail</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Prod Req.</th>
                <th className="py-2.5 px-3 text-left">RM Shortage</th>
                <th className="py-2.5 px-4 text-left whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3F1]">
              {rows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => onNavigate && onNavigate(r.targetPage)}
                  className="hover:bg-[#FAFCFB] transition-colors cursor-pointer"
                >
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#174236] whitespace-nowrap">{r.orderNumber}</td>
                  <td className="py-2.5 px-3 font-medium text-[#0F1E36]">{r.customer}</td>
                  <td className="py-2.5 px-3 text-slate-700">{r.product}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">{r.ordered}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">{r.fgAvail}</td>
                  <td className="py-2.5 px-3 text-right font-bold text-red-600 tabular-nums whitespace-nowrap">{r.prodReq}</td>
                  <td className={`py-2.5 px-3 font-semibold ${r.hasRmShortage ? 'text-red-600' : 'text-[#174236]'}`}>
                    {r.hasRmShortage ? `● ${r.rmShortage}` : '✓ Sufficient RM'}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap"><StatusText status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
