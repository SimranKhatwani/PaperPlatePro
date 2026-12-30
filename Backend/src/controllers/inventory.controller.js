/**
 * @file Inventory controllers
 * Handles stock locations, immutable stock ledger queries, transfers, adjustments, and roll traceability.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as inv from '../services/inventory.service.js';

export const createStockLocation = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Stock location created.', await inv.createStockLocationService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listStockLocations = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Stock locations fetched.', await inv.listStockLocationsService(req.auth, req.query))
);
export const updateStockLocation = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Stock location updated.', await inv.updateStockLocationService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth))
);
export const deleteStockLocation = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Stock location deleted.', await inv.deleteStockLocationService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
export const getLocationStockSummary = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Stock summary fetched.', await inv.getLocationStockSummaryService(req.tenantId, req.query.branch_id || null, req.query.location_id || null, req.auth))
);
export const transferStock = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Stock transferred.', await inv.transferStockService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const adjustStock = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Stock adjusted.', await inv.adjustStockService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listStockLedger = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Stock ledger fetched.', await inv.listStockLedgerService(req.tenantId, req.query, req.auth))
);
export const createRoll = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Roll created and stock posted.', await inv.createRollService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listRolls = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Rolls fetched.', await inv.listRollsService(req.tenantId, req.query, req.auth))
);
export const getRollDetail = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Roll details fetched.', await inv.getRollDetailService(req.tenantId, req.params.id, req.auth))
);
export const updateRoll = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Roll updated.', await inv.updateRollService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth))
);
export const deleteRoll = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Roll deleted.', await inv.deleteRollService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
