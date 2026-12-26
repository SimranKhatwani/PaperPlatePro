/**
 * @file Purchase controllers
 * Handles purchase orders and goods receipt notes (GRN).
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as purchase from '../services/purchase.service.js';

export const createPurchaseOrder = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Purchase order created.', await purchase.createPurchaseOrderService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listPurchaseOrders = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase orders fetched.', await purchase.listPurchaseOrdersService(req.tenantId, req.query, req.auth))
);
export const getPurchaseOrderById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase order fetched.', await purchase.getPurchaseOrderByIdService(req.tenantId, req.params.id, req.auth))
);
export const updatePurchaseOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase order updated.', await purchase.updatePurchaseOrderService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth))
);
export const approvePurchaseOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase order approved.', await purchase.approvePurchaseOrderService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
export const cancelPurchaseOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase order cancelled.', await purchase.cancelPurchaseOrderService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);

export const createGrn = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'GRN created (pending inbound QC).', await purchase.createGrnService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listGrns = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'GRNs fetched.', await purchase.listGrnsService(req.tenantId, req.query, req.auth))
);
export const getGrnById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'GRN fetched.', await purchase.getGrnByIdService(req.tenantId, req.params.id, req.auth))
);
