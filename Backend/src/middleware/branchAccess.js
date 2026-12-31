/**
 * @file Branch-level RBAC access guard middleware.
 * Ensures the target branch belongs to the authenticated tenant and the user is permitted to access it.
 */
import { Branch } from '../models/Branch.model.js';
import { canAccessBranch } from '../rbac/rolePermissions.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * Verifies that a target branch_id belongs to the authenticated tenant
 * and that the authenticated user is authorized to access it.
 */
export const branchAccess = ({ required = true, paramName = 'branchId' } = {}) => {
  return asyncHandler(async (req, _res, next) => {
    if (!req.auth?.tenant_id) {
      throw new ApiError(401, 'Authentication required.');
    }

    const branchId =
      req.params?.[paramName] ||
      req.params?.branch_id ||
      req.body?.branch_id ||
      req.query?.branch_id ||
      req.headers['x-branch-id'] ||
      null;

    if (!branchId) {
      if (required) {
        throw new ApiError(400, 'branch_id is required for this operation.');
      }
      return next();
    }

    const normalizedBranchId = String(branchId).trim();

    // Ensure the branch exists and belongs to the authenticated tenant
    const branch = await Branch.findOne({
      branch_id: normalizedBranchId,
      tenant_id: req.auth.tenant_id,
    }).lean();

    if (!branch) {
      throw new ApiError(404, 'Branch not found in your tenant.');
    }

    // Tenant admin (or branch_scope: 'ALL') can access any branch in their tenant
    const allowed =
      req.auth.is_tenant_admin ||
      canAccessBranch(req.auth.role_assignments, normalizedBranchId);

    if (!allowed) {
      throw new ApiError(
        403,
        'Forbidden: you do not have access to this branch.'
      );
    }

    req.branchId = branch.branch_id;
    req.branch = branch;

    return next();
  });
};
