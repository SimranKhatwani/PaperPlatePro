/**
 * @file Centralized record-level branch isolation helpers.
 * Guarantees branch-restricted users cannot list, read, or mutate records outside
 * req.auth.accessible_branch_ids, even when omitting or manipulating branch_id.
 */
import { ApiError } from './ApiError.js';

export const isAllBranchUser = (authContext) =>
  Boolean(authContext?.is_tenant_admin || authContext?.branch_scope?.allBranches);

/**
 * Applies branch-level restriction to a MongoDB query filter for list/report APIs.
 * - Tenant admin / ALL scope: filters by requestedBranchId only if provided.
 * - Branch-restricted user: validates requestedBranchId if provided (403 on mismatch),
 *   otherwise restricts filter.branch_id to { $in: accessible_branch_ids }.
 */
export const applyBranchFilter = (filter, authContext, requestedBranchId = null) => {
  const normalizedReq = requestedBranchId ? String(requestedBranchId).trim() : null;

  if (isAllBranchUser(authContext)) {
    if (normalizedReq) {
      filter.branch_id = normalizedReq;
    }
    return filter;
  }

  const allowedIds = Array.isArray(authContext?.accessible_branch_ids)
    ? authContext.accessible_branch_ids
    : [];

  if (normalizedReq) {
    if (!allowedIds.includes(normalizedReq)) {
      throw new ApiError(403, 'Forbidden: you do not have access to this branch.');
    }
    filter.branch_id = normalizedReq;
    return filter;
  }

  filter.branch_id = { $in: allowedIds };
  return filter;
};

/**
 * Verifies that an authenticated user is allowed to access a specific record's branch_id.
 * Throws 403 Forbidden for branch-restricted users accessing another branch's document.
 */
export const assertBranchAccess = (authContext, recordBranchId, resourceLabel = 'resource') => {
  if (isAllBranchUser(authContext)) {
    return;
  }

  const allowedIds = Array.isArray(authContext?.accessible_branch_ids)
    ? authContext.accessible_branch_ids
    : [];

  if (!recordBranchId || !allowedIds.includes(String(recordBranchId))) {
    throw new ApiError(403, `Forbidden: you do not have access to this ${resourceLabel}'s branch.`);
  }
};
