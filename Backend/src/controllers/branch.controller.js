/**
 * @file Branch controllers
 * Thin HTTP handlers for tenant-scoped branch CRUD and activation status updates.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAudit } from '../services/auditLog.service.js';
import {
  createBranchService,
  deleteBranchService,
  getBranchByIdService,
  listBranchesService,
  updateBranchService,
  updateBranchStatusService,
} from '../services/branch.service.js';

export const createBranch = asyncHandler(async (req, res) => {
  const branch = await createBranchService(req.tenantId, req.body);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'CREATE',
    module: 'BRANCH',
    recordId: branch.branch_id,
  });
  return ApiResponse.created(res, 'Branch created successfully.', branch);
});

export const listBranches = asyncHandler(async (req, res) => {
  const branches = await listBranchesService(req.auth);
  return ApiResponse.ok(res, 'Branches fetched successfully.', branches);
});

export const getBranchById = asyncHandler(async (req, res) => {
  const branch = await getBranchByIdService(req.tenantId, req.params.id);
  return ApiResponse.ok(res, 'Branch fetched successfully.', branch);
});

export const updateBranch = asyncHandler(async (req, res) => {
  const branch = await updateBranchService(req.tenantId, req.params.id, req.body);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'UPDATE',
    module: 'BRANCH',
    recordId: branch.branch_id,
  });
  return ApiResponse.ok(res, 'Branch updated successfully.', branch);
});

export const updateBranchStatus = asyncHandler(async (req, res) => {
  const branch = await updateBranchStatusService(
    req.tenantId,
    req.params.id,
    req.body.is_active
  );
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'STATUS_UPDATE',
    module: 'BRANCH',
    recordId: branch.branch_id,
  });
  return ApiResponse.ok(res, 'Branch status updated successfully.', branch);
});

export const deleteBranch = asyncHandler(async (req, res) => {
  const result = await deleteBranchService(req.tenantId, req.params.id);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'DELETE',
    module: 'BRANCH',
    recordId: req.params.id,
  });
  return ApiResponse.ok(res, 'Branch deleted successfully.', result);
});
