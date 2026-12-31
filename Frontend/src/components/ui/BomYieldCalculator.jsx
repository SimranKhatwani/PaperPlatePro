/**
 * @file Interactive Multi-Material BOM Estimated Production Yield Calculator.
 * Estimate-only planning tool: NEVER deducts inventory, creates Work Orders, or alters Finished Goods stock.
 * Fetches live branch-aware stock directly from /raw-materials (StockLedger single source of truth).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { extractItems } from './LiveTable.jsx';
import {
  calculateMultiMaterialYield,
  formatPackConversionLabel,
} from '../../utils/yieldCalculator.js';

export function BomYieldCalculator({
  productId = '',
  bomItems = [],
  rawMaterials = [],
  branchId = '',
  sellingUnit = 'PCS',
  piecesPerPack = 1,
}) {
  const [liveMaterials, setLiveMaterials] = useState([]);
  const [loadingStock, setLoadingStock] = useState(false);
  const [stockError, setStockError] = useState('');
  const [availOverrides, setAvailOverrides] = useState({});
  const [targetPieces, setTargetPieces] = useState('');

  const storageKey = productId ? `pf_yield_est_${productId}_${branchId || 'all'}` : '';
  const bomKey = (bomItems || []).map((b) => b.material_id).join('|');

  const fetchLiveStock = useCallback(async ({ forceReset = false } = {}) => {
    setLoadingStock(true);
    setStockError('');
    try {
      const res = await api.get('/raw-materials', {
        params: { branch_id: branchId || undefined, limit: 200 },
        skipCache: true,
      });
      const list = extractItems(res);
      setLiveMaterials(list);

      let saved = null;
      if (!forceReset && storageKey) {
        try {
          const raw = sessionStorage.getItem(storageKey);
          if (raw) saved = JSON.parse(raw);
        } catch {
          saved = null;
        }
      }

      const next = {};
      for (const b of bomItems) {
        if (!forceReset && saved && saved[b.material_id] !== undefined) {
          next[b.material_id] = String(saved[b.material_id]);
        } else {
          const mat = list.find((m) => m.material_id === b.material_id);
          if (mat && mat.current_stock !== undefined && mat.current_stock !== null) {
            next[b.material_id] = String(Number(mat.current_stock));
          }
        }
      }
      setAvailOverrides(next);
      if (forceReset && storageKey) {
        try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
      }
    } catch (err) {
      setStockError(err?.message || 'Failed to fetch live raw material stock.');
    } finally {
      setLoadingStock(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId, bomKey, storageKey]);

  useEffect(() => {
    if (bomKey) {
      fetchLiveStock({ forceReset: false });
    }
  }, [bomKey, fetchLiveStock]);

  const handleAvailChange = (matId, val) => {
    setAvailOverrides((prev) => {
      const next = { ...prev, [matId]: val };
      if (storageKey) {
        try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* ignore */ }
      }
      return next;
    });
  };

  const effectiveMaterials = liveMaterials.length > 0 ? liveMaterials : rawMaterials;

  const materialMap = useMemo(() => {
    const map = new Map();
    for (const m of effectiveMaterials) map.set(m.material_id, m);
    return map;
  }, [effectiveMaterials]);

  const materialUnitsById = useMemo(() => {
    const out = {};
    for (const b of bomItems) {
      const m = materialMap.get(b.material_id);
      out[b.material_id] = m?.unit || b.unit || 'KG';
    }
    return out;
  }, [bomItems, materialMap]);

  const yieldResult = useMemo(() => {
    return calculateMultiMaterialYield({
      bomItems,
      availableByMaterialId: availOverrides,
      materialUnitsById,
      sellingUnit,
      piecesPerPack,
      targetPieces,
    });
  }, [bomItems, availOverrides, materialUnitsById, sellingUnit, piecesPerPack, targetPieces]);

  if (!Array.isArray(bomItems) || bomItems.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-[#DCE5E1] bg-[#F8FBFA] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Calculator className="w-4 h-4 text-[#174236]" />
          <p className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#174236]">
            Estimated Production Yield Calculator
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10.5px] font-semibold text-slate-500">
            Estimate only · {formatPackConversionLabel(sellingUnit, piecesPerPack)}
          </span>
          <button
            type="button"
            onClick={() => fetchLiveStock({ forceReset: true })}
            disabled={loadingStock}
            title="Reset to live stock from inventory"
            className="inline-flex items-center gap-1 h-[24px] px-2 rounded border border-[#D4DFDA] bg-white text-[10.5px] font-semibold text-[#174236] hover:bg-[#EEF4F1] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loadingStock ? 'animate-spin' : ''}`} />
            Sync Stock
          </button>
        </div>
      </div>

      {loadingStock && (
        <div className="flex items-center gap-2 text-[12px] text-[#174236] bg-[#EEF4F1] border border-[#D4DFDA] rounded-lg px-3 py-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Fetching live branch raw material stock...
        </div>
      )}

      {stockError && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-[12px] font-semibold text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{stockError}</span>
        </div>
      )}

      {/* Per-Material Availability Inputs & Max Yield Table */}
      <div className="overflow-x-auto no-scrollbar rounded-lg border border-[#DCE5E1] bg-white">
        <table className="w-full text-[11.5px] border-collapse">
          <thead>
            <tr className="bg-[#EEF4F1] text-[#174236] text-[10px] uppercase tracking-wider border-b border-[#DCE5E1]">
              <th className="py-2 px-3 text-left font-bold">Raw Material</th>
              <th className="py-2 px-2 text-right font-bold">Eff. / Pc</th>
              <th className="py-2 px-2 text-right font-bold">Available Qty</th>
              <th className="py-2 px-2 text-right font-bold">Max Pieces</th>
              <th className="py-2 px-3 text-right font-bold">Est. Remaining</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EDF2F0]">
            {yieldResult.rows.map((r) => {
              const rawVal = availOverrides[r.material_id];
              const hasValue = rawVal !== undefined && rawVal !== '';
              const isZero = hasValue && Number(rawVal) <= 0;
              return (
                <tr key={r.material_id} className={r.isLimiting ? 'bg-amber-50/50' : ''}>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-[#0F1E36]">{r.material_name}</div>
                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      {r.isLimiting && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                          Limiting
                        </span>
                      )}
                      {!r.compatible && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-red-100 text-red-700 border border-red-200">
                          Unit mismatch
                        </span>
                      )}
                      {hasValue && isZero && (
                        <span className="text-[10px] font-semibold text-red-600">
                          No usable stock available
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                    {r.effPerPiece} {r.bomUnit}
                  </td>
                  <td className="py-2.5 px-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.001"
                        aria-label={`Available quantity for ${r.material_name}`}
                        placeholder="0"
                        value={hasValue ? rawVal : ''}
                        onChange={(e) => handleAvailChange(r.material_id, e.target.value)}
                        className="w-24 h-[28px] px-2 text-right text-[12px] font-bold text-[#0F1E36] bg-white border border-[#CBD5D1] rounded focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 tabular-nums"
                      />
                      <span className="text-[11px] font-bold text-[#174236] min-w-[26px] text-left">
                        {r.stockUnit}
                      </span>
                    </div>
                    {!hasValue && !loadingStock && (
                      <div className="text-[10px] text-amber-700 mt-0.5">Stock unavailable</div>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold tabular-nums text-[#0F1E36] whitespace-nowrap">
                    {r.compatible ? `${r.maxPieces.toLocaleString('en-IN')} PCS` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 whitespace-nowrap">
                    {r.compatible ? `${r.remainingAtMax} ${r.bomUnit}` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        <div className="rounded-lg bg-white border border-[#DCE5E1] px-2.5 py-2">
          <p className="text-[9.5px] font-bold uppercase text-slate-400">Est. Finished Pieces</p>
          <p className="text-[15px] font-extrabold text-[#174236] tabular-nums mt-0.5">
            {yieldResult.maxPieces.toLocaleString('en-IN')} PCS
          </p>
        </div>
        <div className="rounded-lg bg-white border border-[#DCE5E1] px-2.5 py-2">
          <p className="text-[9.5px] font-bold uppercase text-slate-400">Complete {yieldResult.sellingUnit}s</p>
          <p className="text-[15px] font-extrabold text-[#0F1E36] tabular-nums mt-0.5">
            {yieldResult.completePacks.toLocaleString('en-IN')} {yieldResult.sellingUnit}
          </p>
        </div>
        <div className="rounded-lg bg-white border border-[#DCE5E1] px-2.5 py-2">
          <p className="text-[9.5px] font-bold uppercase text-slate-400">Loose Pieces</p>
          <p className="text-[15px] font-extrabold text-slate-700 tabular-nums mt-0.5">
            {yieldResult.loosePieces.toLocaleString('en-IN')} PCS
          </p>
        </div>
        <div className="rounded-lg bg-white border border-[#DCE5E1] px-2.5 py-2">
          <p className="text-[9.5px] font-bold uppercase text-slate-400">Limiting Material</p>
          <p className="text-[12px] font-bold text-amber-800 truncate mt-1">
            {yieldResult.limitingMaterial?.material_name || '—'}
          </p>
        </div>
      </div>

      {/* Optional Target Production Capacity Check */}
      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#E6ECE9]">
        <label className="text-[11.5px] font-semibold text-slate-700">Check Target Production (PCS):</label>
        <input
          type="number"
          min="1"
          step="1"
          placeholder={`Max ${yieldResult.maxPieces}`}
          value={targetPieces}
          onChange={(e) => setTargetPieces(e.target.value)}
          className={`w-32 h-[28px] px-2.5 text-[12px] font-semibold bg-white border rounded focus:outline-none focus:ring-2 tabular-nums ${
            yieldResult.targetExceeded
              ? 'border-red-400 focus:ring-red-200'
              : 'border-[#CBD5D1] focus:ring-[#2F6F5E]/25'
          }`}
        />
        {targetPieces !== '' && Number(targetPieces) > 0 && !yieldResult.targetExceeded && (
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#174236]">
            <CheckCircle2 className="w-3.5 h-3.5" /> Within available raw material capacity.
          </span>
        )}
      </div>

      {yieldResult.targetExceeded && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-[11.5px] text-red-700 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Production quantity exceeds estimated material capacity. Maximum possible production: {yieldResult.maxPieces.toLocaleString('en-IN')} PCS.
          </p>
          {yieldResult.targetShortages.map((s) => (
            <p key={s.material_id} className="pl-5">
              • <strong>{s.material_name}</strong>: Required {s.requiredForTarget} {s.bomUnit} | Available {s.availableInBomUnit} {s.bomUnit} | Shortage: <strong>{s.shortageForTarget} {s.bomUnit}</strong>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
