/**
 * @file Dispatch & delivery controllers
 * Handles vehicle dispatches and delivery register records without marking invoices paid.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as dispatch from '../services/dispatch.service.js';

export const createDispatch = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Vehicle dispatch created.', await dispatch.createDispatchService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listDispatches = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Vehicle dispatches fetched.', await dispatch.listDispatchesService(req.tenantId, req.query, req.auth))
);
export const createDelivery = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Delivery record created.', await dispatch.createDeliveryService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listDeliveries = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Delivery records fetched.', await dispatch.listDeliveriesService(req.tenantId, req.query, req.auth))
);
export const updateDeliveryStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Delivery status updated.', await dispatch.updateDeliveryStatusService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth))
);
