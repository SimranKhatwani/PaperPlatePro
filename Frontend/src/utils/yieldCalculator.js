/**
 * @file Shared Finished Goods Unit Conversion & Multi-Material BOM Yield Calculator.
 * Estimate-only planning helpers (never mutate stock or create work orders).
 */

const UNIT_WEIGHT_GRAMS = {
  GRAM: 1,
  GM: 1,
  G: 1,
  KG: 1000,
};

/** Converts quantity between compatible units (e.g. KG <-> GRAM). Returns null if incompatible. */
export function convertUnitQty(qty, fromUnit, toUnit) {
  const n = Number(qty);
  if (!Number.isFinite(n)) return 0;
  const f = String(fromUnit || '').trim().toUpperCase();
  const t = String(toUnit || '').trim().toUpperCase();
  if (!f || !t || f === t) return n;
  if (UNIT_WEIGHT_GRAMS[f] && UNIT_WEIGHT_GRAMS[t]) {
    return (n * UNIT_WEIGHT_GRAMS[f]) / UNIT_WEIGHT_GRAMS[t];
  }
  return null;
}

/** Formats selling/packaging unit conversion label, e.g. "1 PACK = 50 PCS". */
export function formatPackConversionLabel(sellingUnit = 'PCS', piecesPerPack = 1) {
  const u = String(sellingUnit || 'PCS').trim().toUpperCase();
  const ppp = u === 'PCS' ? 1 : Math.max(1, Math.floor(Number(piecesPerPack) || 1));
  return `1 ${u} = ${ppp} PCS`;
}

/** Effective raw material consumption per finished piece including wastage allowance. */
export function effectiveConsumptionPerPiece(qtyPerUnit, wastagePercent = 0) {
  const q = Math.max(0, Number(qtyPerUnit) || 0);
  const w = Math.max(0, Number(wastagePercent) || 0);
  return q * (1 + w / 100);
}

/** Breaks a piece count into complete packs and remaining loose pieces. */
export function calculatePackBreakdown(totalPieces, sellingUnit = 'PCS', piecesPerPack = 1) {
  const pcs = Math.max(0, Math.floor(Number(totalPieces) || 0));
  const u = String(sellingUnit || 'PCS').trim().toUpperCase();
  const ppp = u === 'PCS' ? 1 : Math.max(1, Math.floor(Number(piecesPerPack) || 1));
  const completePacks = Math.floor(pcs / ppp);
  const loosePieces = pcs % ppp;
  return { totalPieces: pcs, sellingUnit: u, piecesPerPack: ppp, completePacks, loosePieces };
}

/**
 * Calculates multi-material production yield from a BOM list.
 * Supports KG <-> GRAM unit conversion automatically.
 * Limiting material = the material yielding the fewest complete finished pieces.
 */
export function calculateMultiMaterialYield({
  bomItems = [],
  availableByMaterialId = {},
  materialUnitsById = {},
  sellingUnit = 'PCS',
  piecesPerPack = 1,
  targetPieces = null,
}) {
  if (!Array.isArray(bomItems) || bomItems.length === 0) {
    return {
      hasBom: false,
      rows: [],
      limitingMaterial: null,
      maxPieces: 0,
      completePacks: 0,
      loosePieces: 0,
      targetExceeded: false,
      targetShortages: [],
    };
  }

  const rows = bomItems.map((b) => {
    const matId = b.material_id;
    const bomUnit = String(b.unit || 'KG').trim().toUpperCase();
    const stockUnit = String(materialUnitsById[matId] || bomUnit).trim().toUpperCase();
    const rawAvailable = Math.max(0, Number(availableByMaterialId[matId] ?? 0));
    const effPerPieceBomUnit = effectiveConsumptionPerPiece(b.quantity_per_unit, b.wastage_percent);

    // Convert available stock into BOM unit for accurate division
    const availInBomUnit = convertUnitQty(rawAvailable, stockUnit, bomUnit);
    const compatible = availInBomUnit !== null;

    const maxPiecesFromMat =
      compatible && effPerPieceBomUnit > 0
        ? Math.floor(availInBomUnit / effPerPieceBomUnit + 1e-9)
        : 0;

    return {
      material_id: matId,
      material_name: b.material_name || matId,
      bomUnit,
      stockUnit,
      compatible,
      availableInput: rawAvailable,
      availableInBomUnit: compatible ? Number(availInBomUnit.toFixed(4)) : null,
      qtyPerPiece: Number(b.quantity_per_unit || 0),
      wastagePercent: Number(b.wastage_percent || 0),
      effPerPiece: Number(effPerPieceBomUnit.toFixed(6)),
      maxPieces: maxPiecesFromMat,
    };
  });

  const compatibleRows = rows.filter((r) => r.compatible && r.effPerPiece > 0);
  const limitingMaterial =
    compatibleRows.length > 0
      ? compatibleRows.reduce((min, cur) => (cur.maxPieces < min.maxPieces ? cur : min))
      : null;

  const maxPieces = limitingMaterial ? limitingMaterial.maxPieces : 0;
  const pack = calculatePackBreakdown(maxPieces, sellingUnit, piecesPerPack);

  const enrichedRows = rows.map((r) => {
    const usedAtMax = r.compatible ? maxPieces * r.effPerPiece : 0;
    const remainingAtMax = r.compatible ? Math.max(0, (r.availableInBomUnit ?? 0) - usedAtMax) : 0;
    const targetNum = targetPieces !== null && targetPieces !== '' ? Number(targetPieces) : null;
    const reqForTarget = targetNum !== null && targetNum > 0 ? targetNum * r.effPerPiece : null;
    const shortageForTarget =
      reqForTarget !== null && r.compatible
        ? Math.max(0, reqForTarget - (r.availableInBomUnit ?? 0))
        : 0;

    return {
      ...r,
      isLimiting: limitingMaterial ? r.material_id === limitingMaterial.material_id : false,
      remainingAtMax: Number(remainingAtMax.toFixed(4)),
      requiredForTarget: reqForTarget !== null ? Number(reqForTarget.toFixed(4)) : null,
      shortageForTarget: Number(shortageForTarget.toFixed(4)),
    };
  });

  const targetNum = targetPieces !== null && targetPieces !== '' ? Number(targetPieces) : null;
  const targetExceeded = targetNum !== null && targetNum > 0 && targetNum > maxPieces;
  const targetShortages = enrichedRows.filter((r) => r.shortageForTarget > 0);

  return {
    hasBom: true,
    rows: enrichedRows,
    limitingMaterial,
    maxPieces,
    completePacks: pack.completePacks,
    loosePieces: pack.loosePieces,
    sellingUnit: pack.sellingUnit,
    piecesPerPack: pack.piecesPerPack,
    targetExceeded,
    targetShortages,
  };
}
