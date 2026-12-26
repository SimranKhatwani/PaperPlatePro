/**
 * @file RBAC permission authorization middleware
 * Evaluates required module:action permissions in the active branch context (returns 403 if missing).
 */
import { getEffectivePermissions } from '../rbac/rolePermissions.js';
import { ApiError } from '../utils/ApiError.js';

export const authorizePermission = (...requiredPermissions) => {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(new ApiError(401, 'Authentication required.'));
    }

    const branchId =
      req.branchId ||
      req.params?.branchId ||
      req.body?.branch_id ||
      req.query?.branch_id ||
      req.headers?.['x-branch-id'] ||
      null;

    // Evaluate permissions within requested branch context when branchId is present
    const effectivePermissions = branchId
      ? getEffectivePermissions(req.auth.role_assignments, branchId)
      : req.auth.permissions;

    const permissionSet = new Set(effectivePermissions);
    const hasAll = requiredPermissions.every((perm) => permissionSet.has(perm));

    if (!hasAll) {
      return next(
        new ApiError(
          403,
          `Forbidden: missing required permission (${requiredPermissions.join(', ')}).`
        )
      );
    }

    return next();
  };
};

export const authorizeAnyPermission = (...requiredPermissions) => {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(new ApiError(401, 'Authentication required.'));
    }

    const permissionSet = new Set(req.auth.permissions);
    const hasAny = requiredPermissions.some((perm) => permissionSet.has(perm));

    if (!hasAny) {
      return next(
        new ApiError(
          403,
          `Forbidden: requires one of (${requiredPermissions.join(', ')}).`
        )
      );
    }

    return next();
  };
};
