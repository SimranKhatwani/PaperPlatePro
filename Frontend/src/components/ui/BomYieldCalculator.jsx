/**
 * @file Interactive Multi-Material BOM Estimated Production Yield Calculator.
 * Estimate-only planning tool: NEVER deducts inventory, creates Work Orders, or alters Finished Goods stock.
 * Supports KG <-> GRAM unit conversion, multiple BOM materials, limiting material detection,
 * complete packs + loose pieces breakdown, and target production capacity validation.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2 } from 'lucide-react';
import {
  calculateMultiMaterialYield,
  formatPackConversionLabel,
} from '../../utils/yieldCalculator.js';

export function BomYieldCalculator({
  bomItems = [],
  rawMaterials = [],
  sellingUnit = 'PCS',
  piecesPerPack = 1,
}) {
  const [availOverrides, setAvailOverrides] = useState({});
  const [targetPieces, setTargetPieces] = useState('');

  const materialMap = useMemo(() => {
    const map = new Map();
    for (const m of rawMaterials) map.set(m.material_id, m);
    return map;
  }, [rawMaterials]);

  const materialUnitsById = useMemo(() => {
    const out = {};
    for (const b of bomItems) {
      const m = materialMap.get(b.material_id);
      out[b.material_id] = m?.unit || b.unit || 'KG';
    }
    return out;
  }, [bomItems, materialMap]);

  // Seed default available stock strictly from actual live Raw Material inventory
  useEffect(() => {
    setAvailOverrides((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const b of bomItems) {
        if (next[b.material_id] === undefined) {
          const m = materialMap.get(b.material_id);
          next[b.material_id] = m?.current_stock !== undefined ? String(m.current_stock) : '0';
          changed = true;
        }
      }
      return changed ? next : prev;
    });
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
        <span className="text-[10.5px] font-semibold text-slate-500">
          Estimate only · Does not deduct stock · {formatPackConversionLabel(sellingUnit, piecesPerPack)}
        </span>
      </div>

      {/* Per-Material Availability Inputs & Max Yield Table */}
      <div className="overflow-x-auto no-scrollbar rounded-lg border border-[#DCE5E1] bg-white">
        <table className="w-full text-[11.5px] border-collapse">
          <thead>
            <tr className="bg-[#EEF4F1] text-[#174236] text-[10px] uppercase tracking-wider border-b border-[#DCE5E1]">
              <th className="py-2 px-2.5 text-left font-bold">Raw Material</th>
              <th className="py-2 px-2 text-right font-bold">Eff. / Pc</th>
              <th className="py-2 px-2 text-right font-bold">Available Qty</th>
              <th className="py-2 px-2 text-right font-bold">Max Pieces</th>
              <th className="py-2 px-2.5 text-right font-bold">Est. Remaining</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EDF2F0]">
            {yieldResult.rows.map((r) => (
              <tr key={r.material_id} className={r.isLimiting ? 'bg-amber-50/60' : ''}>
                <td className="py-2 px-2.5">
                  <div className="font-semibold text-[#0F1E36] flex items-center gap-1.5 flex-wrap">
                    <span>{r.material_name}</span>
                    {r.isLimiting && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        Limiting
                      </span>
                    )}
                    {!r.compatible && (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-red-100 text-red-700">
                        Unit mismatch
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2 px-2 text-right tabular-nums text-slate-600 whitespace-nowrap">
                  {r.effPerPiece} {r.bomUnit}
                </td>
                <td className="py-2 px-2 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      value={availOverrides[r.material_id] ?? '0'}
                      onChange={(e) =>
                        setAvailOverrides((prev) => ({ ...prev, [r.material_id]: e.target.value }))
                      }
                      className="w-20 h-[26px] px-2 text-right text-[11.5px] font-semibold bg-white border border-[#CBD5D1] rounded focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 tabular-nums"
                    />
                    <span className="text-[10.5px] font-semibold text-slate-500">{r.stockUnit}</span>
                  </div>
                </td>
                <td className="py-2 px-2 text-right font-bold tabular-nums text-[#0F1E36] whitespace-nowrap">
                  {r.compatible ? `${r.maxPieces.toLocaleString('en-IN')} PCS` : '—'}
                </td>
                <td className="py-2 px-2.5 text-right tabular-nums text-slate-600 whitespace-nowrap">
                  {r.compatible ? `${r.remainingAtMax} ${r.bomUnit}` : '—'}
                </td>
              </tr>
            ))}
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
