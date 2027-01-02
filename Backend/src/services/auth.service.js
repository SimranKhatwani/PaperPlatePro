/**
 * @file Authentication service
 * Handles tenant-scoped login with bcrypt verification, HS256 JWT signing,
 * session hydration (roles, branches, permissions), and password changes.
 */
import bcrypt from 'bcryptjs';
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
import { encryptCredential } from '../utils/credentialCrypto.js';

const signToken = ({ user, tenant }) => {
  return jwt.sign(
    {
      sub: user.user_id,
      user_id: user.user_id,
      tenant_id: tenant.tenant_id,
    },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: env.JWT_EXPIRES_IN,
    }
  );
};

const buildSessionResponse = async (user, tenant) => {
  const roleAssignments = user.role_assignments_embedded || [];
  const branchScope = getAccessibleBranchScope(roleAssignments);
  const permissions = getEffectivePermissions(roleAssignments);

  let accessibleBranches = [];
  if (branchScope.allBranches) {
    accessibleBranches = await Branch.find({
      tenant_id: tenant.tenant_id,
      is_active: true,
    })
      .select('branch_id branch_name address GSTIN is_active -_id')
      .sort({ createdAt: 1, branch_id: 1 })
      .lean();
  } else if (branchScope.branchIds.length > 0) {
    accessibleBranches = await Branch.find({
      tenant_id: tenant.tenant_id,
      branch_id: { $in: branchScope.branchIds },
      is_active: true,
    })
      .select('branch_id branch_name address GSTIN is_active -_id')
      .sort({ createdAt: 1, branch_id: 1 })
      .lean();
  }

  return {
    user: {
      user_id: user.user_id,
      tenant_id: user.tenant_id,
      name: user.name,
      email: user.email,
      status: user.status,
      is_tenant_admin: isTenantAdmin(roleAssignments),
      role_assignments_embedded: roleAssignments,
    },
    tenant: {
      tenant_id: tenant.tenant_id,
      business_name: tenant.business_name,
      phone: tenant.phone || '',
      email: tenant.email,
      GSTIN: tenant.GSTIN || '',
      PAN: tenant.PAN || '',
      status: tenant.status,
    },
    accessible_branches: accessibleBranches,
    permissions,
  };
};

export const loginService = async ({ email, password, tenant_id, tenant_email }) => {
  const normalizedEmail = email.trim().toLowerCase();

  // Explicit tenant lookup if caller supplied tenant_id or tenant_email
  if (tenant_id || tenant_email) {
    const tenantFilter = tenant_id
      ? { tenant_id: tenant_id.trim() }
      : { email: tenant_email.trim().toLowerCase() };

    const tenant = await Tenant.findOne(tenantFilter).lean();
    if (!tenant || tenant.status !== 'ACTIVE') {
      throw new ApiError(401, 'Invalid credentials or inactive tenant.');
    }

    const user = await User.findOne({
      tenant_id: tenant.tenant_id,
      email: normalizedEmail,
    }).select('+password_hash');

    if (!user || user.status !== 'ACTIVE') {
      throw new ApiError(401, 'Invalid credentials or inactive user account.');
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      throw new ApiError(401, 'Invalid credentials.');
    }

    const token = signToken({ user, tenant });
    const session = await buildSessionResponse(user.toJSON(), tenant);
    return { token, ...session };
  }

  // Email-only login: find matching active user across active tenants
  const candidates = await User.find({
    email: normalizedEmail,
    status: 'ACTIVE',
  }).select('+password_hash');

  if (!candidates.length) {
    throw new ApiError(401, 'Invalid credentials or inactive user account.');
  }

  let matchedUser = null;
  let matchedTenant = null;
  for (const candidate of candidates) {
    const isPasswordValid = await candidate.comparePassword(password);
    if (!isPasswordValid) continue;
    const tenant = await Tenant.findOne({
      tenant_id: candidate.tenant_id,
      status: 'ACTIVE',
    }).lean();
    if (tenant) {
      matchedUser = candidate;
      matchedTenant = tenant;
      break;
    }
  }

  if (!matchedUser || !matchedTenant) {
    throw new ApiError(401, 'Invalid credentials or inactive tenant.');
  }

  const token = signToken({ user: matchedUser, tenant: matchedTenant });
  const session = await buildSessionResponse(matchedUser.toJSON(), matchedTenant);
  return { token, ...session };
};

export const getMeService = async (authContext) => {
  const tenant = await Tenant.findOne({
    tenant_id: authContext.tenant_id,
    status: 'ACTIVE',
  }).lean();

  if (!tenant) {
    throw new ApiError(401, 'Tenant is inactive or does not exist.');
  }

  const user = await User.findOne({
    user_id: authContext.user_id,
    tenant_id: authContext.tenant_id,
  }).lean();

  if (!user || user.status !== 'ACTIVE') {
    throw new ApiError(401, 'User account is inactive or does not exist.');
  }

  return buildSessionResponse(user, tenant);
};

export const changePasswordService = async ({
  userId,
  tenantId,
  currentPassword,
  newPassword,
}) => {
  const user = await User.findOne({
    user_id: userId,
    tenant_id: tenantId,
  }).select('+password_hash');

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw new ApiError(400, 'Current password is incorrect.');
  }

  user.password_hash = await bcrypt.hash(newPassword, 12);
  user.password_enc = encryptCredential(newPassword);
  await user.save();

  return { user_id: user.user_id, updated: true };
};
