import { ApiError } from '../utils/ApiError.js';

/**
 * Ensures every tenant-owned request is strictly scoped to the authenticated
 * user's tenant_id. Rejects any explicit attempt to access another tenant.
 */
export const tenantAccess = (req, _res, next) => {
  if (!req.auth?.tenant_id) {
    return next(new ApiError(401, 'Authenticated tenant context missing.'));
  }

  const authenticatedTenantId = req.auth.tenant_id;

  const suppliedTenantId =
    req.params?.tenantId ||
    req.params?.tenant_id ||
    req.query?.tenant_id ||
    req.body?.tenant_id ||
    req.headers['x-tenant-id'];

  if (suppliedTenantId && String(suppliedTenantId) !== authenticatedTenantId) {
    return next(
      new ApiError(403, 'Forbidden: cross-tenant access is not allowed.')
    );
  }

  // Always overwrite with trusted tenant_id from authenticated session
  req.tenantId = authenticatedTenantId;

  return next();
};
