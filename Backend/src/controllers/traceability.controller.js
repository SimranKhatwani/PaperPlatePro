/**
 * @file Controller for End-to-End Transaction Traceability & Context endpoint.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getTransactionTraceabilityService } from '../services/traceability.service.js';

export const getTransactionTraceability = asyncHandler(async (req, res) => {
  const { type, id } = req.params;
  const data = await getTransactionTraceabilityService(
    req.auth.tenant_id,
    type,
    id,
    req.auth
  );
  return ApiResponse.ok(res, 'Transaction traceability loaded.', data);
});
