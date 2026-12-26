/**
 * @file Financial adjustment controllers
 * Handles customer/supplier credit and debit adjustment creation, posting, and cancellation.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as adj from '../services/financialAdjustment.service.js';

export const createFinancialAdjustment = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Financial adjustment created.', await adj.createFinancialAdjustmentService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listFinancialAdjustments = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Financial adjustments fetched.', await adj.listFinancialAdjustmentsService(req.tenantId, req.query, req.auth))
);
export const postFinancialAdjustment = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Financial adjustment posted.', await adj.postFinancialAdjustmentService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
export const cancelFinancialAdjustment = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Financial adjustment cancelled.', await adj.cancelFinancialAdjustmentService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
