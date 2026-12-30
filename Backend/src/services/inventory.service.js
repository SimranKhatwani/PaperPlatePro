/**
 * @file Inventory, stock ledger, and roll traceability service
 * All stock balances and roll locations are derived from immutable STOCK_LEDGER entries.
 */
import { StockLocation } from '../models/StockLocation.model.js';
import { StockLedger } from '../models/StockLedger.model.js';
import { Roll } from '../models/Roll.model.js';
import { RawMaterial } from '../models/RawMaterial.model.js';
import { FinishedGood } from '../models/FinishedGood.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round3, toNumber } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
import { logAudit } from './auditLog.service.js';

export const getStockBalance = async ({
  tenantId,
  branchId = null,
  locationId = null,
  itemType,
  itemId,
  session = null,
}) => {
  const match = {
    tenant_id: tenantId,
    item_type: itemType,
    item_id: itemId,
  };
  if (branchId) match.branch_id = branchId;
  if (locationId) match.location_id = locationId;

  const agg = StockLedger.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        total_in: { $sum: '$quantity_in' },
        total_out: { $sum: '$quantity_out' },
      },
    },
  ]);

  if (session) agg.session(session);
  const result = await agg;
  if (!result.length) return 0;
  return round3(toNumber(result[0].total_in) - toNumber(result[0].total_out));
};

export const getBulkStockBalances = async ({ tenantId, branchId = null, itemType }) => {
  const match = { tenant_id: tenantId, item_type: itemType };
  if (branchId) match.branch_id = branchId;

  const rows = await StockLedger.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$item_id',
        total_in: { $sum: '$quantity_in' },
        total_out: { $sum: '$quantity_out' },
      },
    },
  ]);

  const map = new Map();
  for (const row of rows) {
    map.set(row._id, round3(toNumber(row.total_in) - toNumber(row.total_out)));
  }
  return map;
};

/**
 * Central immutable stock ledger posting function.
 * Validates sufficient stock before any OUT movement unless explicitly allowed.
 */
export const postStockLedgerEntry = async ({
  tenantId,
  branchId,
  locationId,
  itemType,
  itemId,
  rollId = null,
  transactionType,
  sourceType,
  sourceId,
  transactionGroupId = null,
  quantityIn = 0,
  quantityOut = 0,
  transactionDate = new Date(),
  createdBy,
  allowNegative = false,
  session = null,
}) => {
  const qtyIn = round3(Number(quantityIn) || 0);
  const qtyOut = round3(Number(quantityOut) || 0);

  if (qtyIn < 0 || qtyOut < 0) {
    throw new ApiError(400, 'Stock quantities cannot be negative.');
  }
  if (qtyIn === 0 && qtyOut === 0) {
    throw new ApiError(400, 'Either quantity_in or quantity_out must be greater than zero.');
  }

  const location = await StockLocation.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
    location_id: locationId,
    is_active: true,
  })
    .session(session || null)
    .lean();

  if (!location) {
    throw new ApiError(404, `Active stock location '${locationId}' not found in branch '${branchId}'.`);
  }

  const currentBalance = await getStockBalance({
    tenantId,
    branchId,
    locationId,
    itemType,
    itemId,
    session,
  });

  const newBalance = round3(currentBalance + qtyIn - qtyOut);
  if (!allowNegative && newBalance < 0) {
    throw new ApiError(
      409,
      `Insufficient stock for ${itemType} '${itemId}' at location '${location.location_name}' (available: ${currentBalance}, requested out: ${qtyOut}).`,
      null,
      'INSUFFICIENT_STOCK'
    );
  }

  const [entry] = await StockLedger.create(
    [
      {
        ledger_id: generateId('LDG'),
        tenant_id: tenantId,
        branch_id: branchId,
        location_id: locationId,
        item_type: itemType,
        item_id: itemId,
        roll_id: rollId || null,
        transaction_type: transactionType,
        source_type: sourceType,
        source_id: sourceId,
        transaction_group_id: transactionGroupId || null,
        quantity_in: String(qtyIn),
        quantity_out: String(qtyOut),
        balance_qty: String(newBalance),
        transaction_date: transactionDate,
        created_by: createdBy,
      },
    ],
    sessionOpt(session)
  );

  return entry.toJSON();
};

export const getRollCurrentLocation = async (tenantId, rollId) => {
  const latest = await StockLedger.findOne({
    tenant_id: tenantId,
    roll_id: rollId,
  })
    .sort({ createdAt: -1, transaction_date: -1 })
    .lean();

  if (!latest) return null;

  const location = await StockLocation.findOne({
    tenant_id: tenantId,
    location_id: latest.location_id,
  })
    .select('location_id location_name location_code location_type branch_id -_id')
    .lean();

  return location || { location_id: latest.location_id, branch_id: latest.branch_id };
};

// ---------------- Stock Locations ----------------
export const createStockLocationService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const code = payload.location_code.trim().toUpperCase();
    const existing = await StockLocation.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      location_code: code,
    })
      .session(session)
      .lean();

    if (existing) {
      throw new ApiError(409, `Stock location code '${code}' already exists in this branch.`);
    }

    const [loc] = await StockLocation.create(
      [
        {
          location_id: generateId('LOC'),
          tenant_id: tenantId,
          branch_id: branchId,
          location_name: payload.location_name.trim(),
          location_code: code,
          location_type: payload.location_type || 'RAW_MATERIAL_STORE',
          description: payload.description ? payload.description.trim() : '',
          is_active: payload.is_active !== undefined ? Boolean(payload.is_active) : true,
        },
      ],
      sessionOpt(session)
    );

    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'CREATE',
      module: 'STOCK_LOCATION',
      recordId: loc.location_id,
      session,
    });

    return loc.toJSON();
  });
};

export const listStockLocationsService = async (authContext, query = {}) => {
  const filter = { tenant_id: authContext.tenant_id };
  if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  } else if (!authContext.is_tenant_admin && !authContext.branch_scope.allBranches) {
    filter.branch_id = { $in: authContext.branch_scope.branchIds };
  }
  if (query.is_active !== undefined) {
    filter.is_active = query.is_active === 'true' || query.is_active === true;
  }
  if (query.location_type) {
    filter.location_type = String(query.location_type).toUpperCase();
  }

  const locations = await StockLocation.find(filter).sort({ createdAt: -1 });
  return locations.map((l) => l.toJSON());
};

export const updateStockLocationService = async (tenantId, locationId, payload, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const loc = await StockLocation.findOne({ tenant_id: tenantId, location_id: locationId }).session(session);
    if (!loc) throw new ApiError(404, 'Stock location not found.');
    if (authContext) assertBranchAccess(authContext, loc.branch_id, 'stock location');

    if (payload.location_name !== undefined) loc.location_name = payload.location_name.trim();
    if (payload.location_type !== undefined) loc.location_type = payload.location_type;
    if (payload.description !== undefined) loc.description = payload.description.trim();
    if (payload.is_active !== undefined) loc.is_active = Boolean(payload.is_active);

    await loc.save(sessionOpt(session));
    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'UPDATE',
      module: 'STOCK_LOCATION',
      recordId: loc.location_id,
      session,
    });
    return loc.toJSON();
  });
};

export const getLocationStockSummaryService = async (tenantId, branchId = null, locationId = null, authContext = null) => {
  const match = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(match, authContext, branchId);
  } else if (branchId) {
    match.branch_id = branchId;
  }
  if (locationId) match.location_id = locationId;

  const rows = await StockLedger.aggregate([
    { $match: match },
    {
      $group: {
        _id: {
          branch_id: '$branch_id',
          location_id: '$location_id',
          item_type: '$item_type',
          item_id: '$item_id',
        },
        total_in: { $sum: '$quantity_in' },
        total_out: { $sum: '$quantity_out' },
      },
    },
    {
      $project: {
        _id: 0,
        branch_id: '$_id.branch_id',
        location_id: '$_id.location_id',
        item_type: '$_id.item_type',
        item_id: '$_id.item_id',
        total_in: { $toDouble: '$total_in' },
        total_out: { $toDouble: '$total_out' },
        current_stock: { $round: [{ $subtract: [{ $toDouble: '$total_in' }, { $toDouble: '$total_out' }] }, 3] },
      },
    },
    { $sort: { location_id: 1, item_type: 1, item_id: 1 } },
  ]);

  return rows;
};

// ---------------- Transfers & Adjustments ----------------
export const transferStockService = async (tenantId, branchId, payload, actorUserId) => {
  if (payload.from_location_id === payload.to_location_id) {
    throw new ApiError(400, 'Source and destination locations must be different.');
  }

  return withTransaction(async (session) => {
    const groupId = generateId('TRG');

    const itemExists =
      payload.item_type === 'RAW_MATERIAL'
        ? await RawMaterial.findOne({ tenant_id: tenantId, material_id: payload.item_id }).session(session).lean()
        : await FinishedGood.findOne({ tenant_id: tenantId, product_id: payload.item_id }).session(session).lean();
    if (!itemExists) {
      throw new ApiError(404, `${payload.item_type} '${payload.item_id}' not found.`);
    }

    const outEntry = await postStockLedgerEntry({
      tenantId,
      branchId,
      locationId: payload.from_location_id,
      itemType: payload.item_type,
      itemId: payload.item_id,
      rollId: payload.roll_id || null,
      transactionType: 'TRANSFER_OUT',
      sourceType: 'STOCK_TRANSFER',
      sourceId: groupId,
      transactionGroupId: groupId,
      quantityOut: payload.quantity,
      createdBy: actorUserId,
      session,
    });

    const inEntry = await postStockLedgerEntry({
      tenantId,
      branchId,
      locationId: payload.to_location_id,
      itemType: payload.item_type,
      itemId: payload.item_id,
      rollId: payload.roll_id || null,
      transactionType: 'TRANSFER_IN',
      sourceType: 'STOCK_TRANSFER',
      sourceId: groupId,
      transactionGroupId: groupId,
      quantityIn: payload.quantity,
      createdBy: actorUserId,
      session,
    });

    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'TRANSFER',
      module: 'STOCK_LEDGER',
      recordId: groupId,
      session,
    });

    return { transaction_group_id: groupId, out_entry: outEntry, in_entry: inEntry };
  });
};

export const adjustStockService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const qtyIn = payload.direction === 'IN' ? payload.quantity : 0;
    const qtyOut = payload.direction === 'OUT' ? payload.quantity : 0;
    const groupId = generateId('ADJ');

    const entry = await postStockLedgerEntry({
      tenantId,
      branchId,
      locationId: payload.location_id,
      itemType: payload.item_type,
      itemId: payload.item_id,
      rollId: payload.roll_id || null,
      transactionType: 'ADJUSTMENT',
      sourceType: 'MANUAL_ADJUSTMENT',
      sourceId: groupId,
      transactionGroupId: groupId,
      quantityIn: qtyIn,
      quantityOut: qtyOut,
      createdBy: actorUserId,
      session,
    });

    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'ADJUST',
      module: 'STOCK_LEDGER',
      recordId: entry.ledger_id,
      session,
    });

    return entry;
  });
};

export const listStockLedgerService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-transaction_date');
  const filter = { tenant_id: tenantId };

  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.location_id) filter.location_id = String(query.location_id).trim();
  if (query.item_type) filter.item_type = String(query.item_type).toUpperCase();
  if (query.item_id) filter.item_id = String(query.item_id).trim();
  if (query.roll_id) filter.roll_id = String(query.roll_id).trim();
  if (query.transaction_type) filter.transaction_type = String(query.transaction_type).toUpperCase();
  if (query.source_type) filter.source_type = String(query.source_type).toUpperCase();
  if (query.source_id) filter.source_id = String(query.source_id).trim();
  if (query.from_date || query.to_date) {
    filter.transaction_date = {};
    if (query.from_date) filter.transaction_date.$gte = new Date(query.from_date);
    if (query.to_date) filter.transaction_date.$lte = new Date(query.to_date);
  }

  const [items, total] = await Promise.all([
    StockLedger.find(filter).sort(sort).skip(skip).limit(limit),
    StockLedger.countDocuments(filter),
  ]);

  return buildPaginatedResult(
    items.map((doc) => doc.toJSON()),
    total,
    { page, limit }
  );
};

// ---------------- Rolls Traceability ----------------
export const listRollsService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenant_id: tenantId };

  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.material_id) filter.material_id = String(query.material_id).trim();
  if (query.grn_id) filter.grn_id = String(query.grn_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [rolls, total] = await Promise.all([
    Roll.find(filter).sort(sort).skip(skip).limit(limit),
    Roll.countDocuments(filter),
  ]);

  const enriched = await Promise.all(
    rolls.map(async (r) => {
      const json = r.toJSON();
      json.current_location = await getRollCurrentLocation(tenantId, json.roll_id);
      return json;
    })
  );

  return buildPaginatedResult(enriched, total, { page, limit });
};

export const getRollDetailService = async (tenantId, rollId, authContext = null) => {
  const roll = await Roll.findOne({ tenant_id: tenantId, roll_id: rollId });
  if (!roll) throw new ApiError(404, 'Roll not found.');
  if (authContext) assertBranchAccess(authContext, roll.branch_id, 'roll');

  const [currentLocation, history] = await Promise.all([
    getRollCurrentLocation(tenantId, rollId),
    StockLedger.find({ tenant_id: tenantId, roll_id: rollId }).sort({ createdAt: -1 }),
  ]);

  return {
    roll: roll.toJSON(),
    current_location: currentLocation,
    movement_history: history.map((h) => h.toJSON()),
  };
};

export const deleteStockLocationService = async (tenantId, locationId, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const loc = await StockLocation.findOne({ tenant_id: tenantId, location_id: locationId }).session(session);
    if (!loc) throw new ApiError(404, 'Stock location not found.');
    if (authContext) assertBranchAccess(authContext, loc.branch_id, 'stock location');

    const hasLedger = await StockLedger.findOne({ tenant_id: tenantId, location_id: locationId }).session(session).lean();
    if (hasLedger) {
      throw new ApiError(409, 'Cannot delete a stock location that has stock ledger history. Deactivate it instead.');
    }

    await StockLocation.deleteOne({ tenant_id: tenantId, location_id: locationId }, sessionOpt(session));
    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'DELETE',
      module: 'STOCK_LOCATION',
      recordId: locationId,
      session,
    });
    return { deleted: true, location_id: locationId };
  });
};

export const createRollService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const rollNumber = String(payload.roll_number || '').trim();
    if (!rollNumber) throw new ApiError(400, 'Roll number is required.');

    const dup = await Roll.findOne({ tenant_id: tenantId, roll_number: rollNumber })
      .session(session)
      .lean();
    if (dup) throw new ApiError(409, `Roll number '${rollNumber}' already exists.`);

    const materialId = String(payload.material_id || '').trim();
    if (!materialId) throw new ApiError(400, 'Raw material is required.');
    const mat = await RawMaterial.findOne({ tenant_id: tenantId, material_id: materialId })
      .session(session)
      .lean();
    if (!mat) throw new ApiError(404, 'Raw material not found.');

    const locationId = String(payload.location_id || '').trim();
    if (!locationId) throw new ApiError(400, 'Location / warehouse is required.');
    const loc = await StockLocation.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      location_id: locationId,
      is_active: true,
    })
      .session(session)
      .lean();
    if (!loc) throw new ApiError(404, 'Active stock location not found in this branch.');

    const netWeight = round3(Number(payload.net_weight ?? payload.received_weight ?? 0));
    if (!Number.isFinite(netWeight) || netWeight <= 0) {
      throw new ApiError(400, 'Net weight must be greater than zero.');
    }
    const grossWeight = payload.gross_weight !== undefined && payload.gross_weight !== ''
      ? round3(Number(payload.gross_weight))
      : netWeight;
    if (grossWeight < netWeight) {
      throw new ApiError(400, `Net weight (${netWeight}) cannot exceed gross weight (${grossWeight}).`);
    }

    const existingCount = await Roll.countDocuments({ tenant_id: tenantId }).session(session);
    const traceabilityCode = String(payload.traceability_code || '').trim().toUpperCase()
      || `ROLL-${String(existingCount + 1).padStart(3, '0')}`;

    const rollId = generateId('ROLL');
    const allowedStatuses = ['PENDING_QC', 'AVAILABLE', 'PARTIALLY_CONSUMED', 'CONSUMED', 'REJECTED', 'RETURNED'];
    const status = String(payload.status || 'AVAILABLE').trim().toUpperCase();
    const safeStatus = allowedStatuses.includes(status) ? status : 'AVAILABLE';

    const [roll] = await Roll.create(
      [
        {
          roll_id: rollId,
          traceability_code: traceabilityCode,
          tenant_id: tenantId,
          branch_id: branchId,
          grn_id: String(payload.grn_id || 'MANUAL').trim() || 'MANUAL',
          supplier_id: payload.supplier_id ? String(payload.supplier_id).trim() : null,
          batch_lot_no: String(payload.batch_lot_no || '').trim(),
          material_id: mat.material_id,
          roll_number: rollNumber,
          received_date: payload.received_date ? new Date(payload.received_date) : new Date(),
          width_in: payload.width_in !== '' && payload.width_in !== undefined ? Number(payload.width_in) : null,
          length_m: payload.length_m !== '' && payload.length_m !== undefined ? Number(payload.length_m) : null,
          gross_weight: String(grossWeight),
          gsm_avg: payload.gsm_avg !== '' && payload.gsm_avg !== undefined ? Number(payload.gsm_avg) : null,
          notes: String(payload.notes || '').trim(),
          is_active: payload.is_active !== false,
          received_weight: String(netWeight),
          consumed_weight: '0',
          remaining_weight: String(netWeight),
          status: safeStatus,
        },
      ],
      sessionOpt(session)
    );

    const ledgerEntry = await postStockLedgerEntry({
      tenantId,
      branchId,
      locationId: loc.location_id,
      itemType: 'RAW_MATERIAL',
      itemId: mat.material_id,
      rollId,
      transactionType: 'IN',
      sourceType: 'MANUAL_ROLL',
      sourceId: rollId,
      quantityIn: netWeight,
      createdBy: actorUserId,
      session,
    });

    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'CREATE',
      module: 'ROLL',
      recordId: rollId,
      session,
    });

    return {
      roll: roll.toJSON(),
      stock_ledger_entry: ledgerEntry,
      current_location: {
        location_id: loc.location_id,
        location_name: loc.location_name,
        location_code: loc.location_code,
      },
    };
  });
};

export const updateRollService = async (tenantId, rollId, payload, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const roll = await Roll.findOne({ tenant_id: tenantId, roll_id: rollId }).session(session);
    if (!roll) throw new ApiError(404, 'Roll not found.');
    if (authContext) assertBranchAccess(authContext, roll.branch_id, 'roll');

    if (payload.roll_number !== undefined && String(payload.roll_number).trim()) {
      const nextNum = String(payload.roll_number).trim();
      const dup = await Roll.findOne({
        tenant_id: tenantId,
        roll_number: nextNum,
        roll_id: { $ne: rollId },
      })
        .session(session)
        .lean();
      if (dup) throw new ApiError(409, `Roll number '${nextNum}' already exists.`);
      roll.roll_number = nextNum;
    }

    const allowedStatuses = ['PENDING_QC', 'AVAILABLE', 'PARTIALLY_CONSUMED', 'CONSUMED', 'REJECTED', 'RETURNED'];
    if (payload.status !== undefined) {
      const st = String(payload.status).trim().toUpperCase();
      if (!allowedStatuses.includes(st)) {
        throw new ApiError(400, `Invalid roll status '${st}'.`);
      }
      roll.status = st;
    }

    if (payload.received_weight !== undefined && Number(payload.received_weight) >= 0) {
      const consumed = toNumber(roll.consumed_weight);
      const nextReceived = Number(payload.received_weight);
      if (nextReceived < consumed) {
        throw new ApiError(409, `Received weight (${nextReceived}) cannot be less than consumed weight (${consumed}).`);
      }
      roll.received_weight = String(nextReceived);
      roll.remaining_weight = String(Math.max(0, round3(nextReceived - consumed)));
    }
    if (payload.gross_weight !== undefined && payload.gross_weight !== '') {
      roll.gross_weight = String(round3(Number(payload.gross_weight)));
    }
    if (payload.width_in !== undefined) roll.width_in = payload.width_in === '' ? null : Number(payload.width_in);
    if (payload.length_m !== undefined) roll.length_m = payload.length_m === '' ? null : Number(payload.length_m);
    if (payload.gsm_avg !== undefined) roll.gsm_avg = payload.gsm_avg === '' ? null : Number(payload.gsm_avg);
    if (payload.batch_lot_no !== undefined) roll.batch_lot_no = String(payload.batch_lot_no || '').trim();
    if (payload.notes !== undefined) roll.notes = String(payload.notes || '').trim();
    if (payload.is_active !== undefined) roll.is_active = Boolean(payload.is_active);

    await roll.save(sessionOpt(session));
    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'UPDATE',
      module: 'ROLL',
      recordId: rollId,
      session,
    });
    return roll.toJSON();
  });
};

export const deleteRollService = async (tenantId, rollId, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const roll = await Roll.findOne({ tenant_id: tenantId, roll_id: rollId }).session(session);
    if (!roll) throw new ApiError(404, 'Roll not found.');
    if (authContext) assertBranchAccess(authContext, roll.branch_id, 'roll');

    if (toNumber(roll.consumed_weight) > 0) {
      throw new ApiError(409, 'Cannot delete a roll that has already been partially or fully consumed.');
    }

    await Roll.deleteOne({ tenant_id: tenantId, roll_id: rollId }, sessionOpt(session));
    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'DELETE',
      module: 'ROLL',
      recordId: rollId,
      session,
    });
    return { deleted: true, roll_id: rollId };
  });
};
