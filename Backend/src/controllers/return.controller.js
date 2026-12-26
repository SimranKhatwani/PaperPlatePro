/**
 * @file Returns controllers
 * Handles sales returns and purchase returns against original invoices or GRNs.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as ret from '../services/return.service.js';

export const createReturn = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Return created.', await ret.createReturnService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listReturns = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Returns fetched.', await ret.listReturnsService(req.tenantId, req.query, req.auth))
);
export const approveReturn = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Return approved and stock updated.', await ret.approveReturnService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth))
);
