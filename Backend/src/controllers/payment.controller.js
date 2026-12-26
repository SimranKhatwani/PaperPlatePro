/**
 * @file Payment controllers
 * Handles customer receipts, supplier payments, embedded allocations, and cancellations.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as pay from '../services/payment.service.js';

export const createPayment = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Payment recorded.', await pay.createPaymentService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listPayments = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Payments fetched.', await pay.listPaymentsService(req.tenantId, req.query, req.auth))
);
export const cancelPayment = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Payment cancelled.', await pay.cancelPaymentService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
