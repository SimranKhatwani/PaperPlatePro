/**
 * @file JWT authentication middleware
 * Verifies HS256 token (Bearer header or HttpOnly cookie), checks active Tenant & User,
 * and attaches backend-computed permissions & branch scope to req.auth.
 */
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Tenant } from '../models/Tenant.model.js';
import { User } from '../models/User.model.js';
import { Branch } from '../models/Branch.model.js';
import {
  getAccessibleBranchScope,
  getEffectivePermissions,
  isTenantAdmin,
} from '../rbac/rolePermissions.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const extractToken = (req) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.access_token) {
    return req.cookies.access_token;
  }
  return null;
};

export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw new ApiError(401, 'Authentication required. Please log in.');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new ApiError(401, 'Session expired. Please log in again.');
    }
    throw new ApiError(401, 'Invalid authentication token.');
  }

  if (
    payload?.token_type === 'PLATFORM_SUPER_ADMIN' ||
    !payload?.user_id ||
    !payload?.tenant_id
  ) {
    throw new ApiError(401, 'Invalid token claims.');
  }

  const tenant = await Tenant.findOne({
    tenant_id: payload.tenant_id,
    status: 'ACTIVE',
  }).lean();

  if (!tenant) {
    throw new ApiError(401, 'Tenant is inactive or does not exist.');
  }

  const user = await User.findOne({
    user_id: payload.user_id,
    tenant_id: payload.tenant_id,
  }).lean();

  if (!user) {
    throw new ApiError(401, 'User account not found.');
  }

  if (user.status !== 'ACTIVE') {
    throw new ApiError(403, `User account is ${user.status.toLowerCase()}.`);
  }

  const roleAssignments = user.role_assignments_embedded || [];
  const adminFlag = isTenantAdmin(roleAssignments);
  const branchScope = getAccessibleBranchScope(roleAssignments);
  const permissions = getEffectivePermissions(roleAssignments);

  let accessibleBranchIds = [];
  if (branchScope.allBranches) {
    const branches = await Branch.find({
      tenant_id: tenant.tenant_id,
      is_active: true,
    })
      .select('branch_id -_id')
      .lean();
    accessibleBranchIds = branches.map((b) => b.branch_id);
  } else {
    accessibleBranchIds = branchScope.branchIds;
  }

  // Never trust frontend-provided identity; attach verified identity only
  req.auth = {
    user_id: user.user_id,
    tenant_id: tenant.tenant_id,
    email: user.email,
    name: user.name,
    status: user.status,
    role_assignments: roleAssignments,
    is_tenant_admin: adminFlag,
    branch_scope: branchScope,
    accessible_branch_ids: accessibleBranchIds,
    permissions,
    tenant: {
      tenant_id: tenant.tenant_id,
      business_name: tenant.business_name,
      email: tenant.email,
      status: tenant.status,
    },
  };

  req.user = req.auth;
  req.tenantId = tenant.tenant_id;

  next();
});
