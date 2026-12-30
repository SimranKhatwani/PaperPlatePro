/**
 * @file Production controllers
 * Handles work orders, material issues, production entries, and packaging into FG inventory.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as prod from '../services/production.service.js';

export const createWorkOrder = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Work order created.', await prod.createWorkOrderService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const moveToWip = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Moved to Work in Process.', await prod.moveToWipService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listWorkOrders = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Work orders fetched.', await prod.listWorkOrdersService(req.tenantId, req.query, req.auth))
);
export const getWorkOrderById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Work order fetched.', await prod.getWorkOrderByIdService(req.tenantId, req.params.id, req.auth))
);
export const createMaterialIssue = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Materials issued.', await prod.createMaterialIssueService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const createProductionEntry = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Production entry recorded (pending outbound QC).', await prod.createProductionEntryService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const sendToOutboundQc = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Production recorded and sent to Outbound QC.', await prod.sendToOutboundQcService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listProductionEntries = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Production entries fetched.', await prod.listProductionEntriesService(req.tenantId, req.query, req.auth))
);
export const createPackaging = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Packaging recorded and stock posted.', await prod.createPackagingService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listPackaging = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Packaging records fetched.', await prod.listPackagingService(req.tenantId, req.query, req.auth))
);
