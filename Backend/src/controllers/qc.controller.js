/**
 * @file Quality Control controllers
 * Handles inbound (GRN) and outbound (production) QC inspections and approvals.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as qc from '../services/qc.service.js';

export const createQcInspection = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'QC inspection recorded.', await qc.createQcInspectionService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const approveQcInspection = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'QC inspection finalized.', await qc.approveQcInspectionService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth))
);
export const listQcInspections = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'QC inspections fetched.', await qc.listQcInspectionsService(req.tenantId, req.query, req.auth))
);
