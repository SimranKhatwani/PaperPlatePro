/**
 * @file User management service
 * Manages tenant-scoped users, bcrypt password hashing, status updates, and embedded role assignments.
 */
import bcrypt from 'bcryptjs';
import { User } from '../models/User.model.js';
import { Branch } from '../models/Branch.model.js';
import { ROLES, ROLE_DEFINITIONS } from '../rbac/roles.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { encryptCredential, decryptCredential } from '../utils/credentialCrypto.js';

const normalizeRoleAssignment = async (tenantId, input) => {
  const normalizedRoleName = String(input.role_name || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');

  if (!normalizedRoleName || normalizedRoleName.length < 2) {
    throw new ApiError(400, 'Role name must be at least 2 characters.');
  }

  const roleDef = ROLE_DEFINITIONS[normalizedRoleName] || {
    role_id: `ROLE_CUSTOM_${normalizedRoleName.replace(/[^A-Z0-9_]/g, '')}`,
    role_name: normalizedRoleName,
    default_branch_scope: 'ASSIGNED',
  };

  let branchScope = input.branch_scope || roleDef.default_branch_scope;
  let branchId = input.branch_id ?? null;

  if (roleDef.role_name === ROLES.TENANT_ADMIN) {
    branchScope = 'ALL';
    branchId = null;
  } else if (branchScope === 'ASSIGNED') {
    if (!branchId) {
      throw new ApiError(
        400,
        `branch_id is required when assigning role ${roleDef.role_name} with ASSIGNED branch scope.`
      );
    }

    const branch = await Branch.findOne({
      branch_id: branchId,
      tenant_id: tenantId,
    }).lean();

    if (!branch) {
      throw new ApiError(404, `Branch '${branchId}' not found in your tenant.`);
    }
  } else {
    branchId = null;
  }

  return {
    role_id: roleDef.role_id,
    role_name: roleDef.role_name,
    branch_id: branchId,
    branch_scope: branchScope,
    assigned_permissions: Array.from(new Set(input.assigned_permissions || [])),
  };
};

export const createUserService = async (tenantId, payload) => {
  const normalizedEmail = payload.email.trim().toLowerCase();

  const existing = await User.findOne({
    tenant_id: tenantId,
    email: normalizedEmail,
  }).lean();

  if (existing) {
    throw new ApiError(409, 'A user with this email already exists in your tenant.');
  }

  const normalizedAssignments = [];
  if (Array.isArray(payload.role_assignments_embedded)) {
    for (const assignment of payload.role_assignments_embedded) {
      normalizedAssignments.push(await normalizeRoleAssignment(tenantId, assignment));
    }
  }

  const passwordHash = await bcrypt.hash(payload.password, 12);
  const passwordEnc = encryptCredential(payload.password);

  const user = await User.create({
    user_id: generateId('USR'),
    tenant_id: tenantId,
    name: payload.name.trim(),
    email: normalizedEmail,
    phone: (payload.phone || '').trim(),
    address: (payload.address || '').trim(),
    password_hash: passwordHash,
    password_enc: passwordEnc,
    status: payload.status || 'ACTIVE',
    role_assignments_embedded: normalizedAssignments,
  });

  return user.toJSON();
};

export const listUsersService = async (tenantId, query = {}) => {
  const filter = { tenant_id: tenantId };

  if (query.status) {
    filter.status = String(query.status).toUpperCase();
  }

  if (query.branch_id) {
    filter['role_assignments_embedded.branch_id'] = String(query.branch_id).trim();
  }

  const users = await User.find(filter).sort({ createdAt: -1 });
  return users.map((user) => user.toJSON());
};

export const getUserByIdService = async (tenantId, userId) => {
  const user = await User.findOne({
    tenant_id: tenantId,
    user_id: userId,
  });

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  return user.toJSON();
};

export const updateUserService = async (tenantId, userId, payload) => {
  const user = await User.findOne({
    tenant_id: tenantId,
    user_id: userId,
  });

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  if (payload.name !== undefined) {
    user.name = payload.name.trim();
  }

  if (payload.phone !== undefined) {
    user.phone = String(payload.phone).trim();
  }

  if (payload.address !== undefined) {
    user.address = String(payload.address).trim();
  }

  if (payload.password) {
    user.password_hash = await bcrypt.hash(payload.password, 12);
    user.password_enc = encryptCredential(payload.password);
  }

  if (payload.email !== undefined) {
    const normalizedEmail = payload.email.trim().toLowerCase();
    if (normalizedEmail !== user.email) {
      const duplicate = await User.findOne({
        tenant_id: tenantId,
        email: normalizedEmail,
        user_id: { $ne: userId },
      }).lean();
      if (duplicate) {
        throw new ApiError(409, 'Email is already in use by another user in your tenant.');
      }
      user.email = normalizedEmail;
    }
  }

  await user.save();
  return user.toJSON();
};

export const updateUserStatusService = async (tenantId, userId, status, actorUserId) => {
  const user = await User.findOne({
    tenant_id: tenantId,
    user_id: userId,
  });

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  if (user.user_id === actorUserId && status !== 'ACTIVE') {
    throw new ApiError(400, 'You cannot deactivate or suspend your own account.');
  }

  user.status = status;
  await user.save();
  return user.toJSON();
};

export const assignRoleService = async (tenantId, userId, roleInput) => {
  const user = await User.findOne({
    tenant_id: tenantId,
    user_id: userId,
  });

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const normalized = await normalizeRoleAssignment(tenantId, roleInput);

  if (roleInput.replace_all === true) {
    // Preserve any existing custom assigned_permissions if the caller didn't pass new ones
    const existingPerms = Array.isArray(roleInput.assigned_permissions)
      ? normalized.assigned_permissions
      : (user.role_assignments_embedded?.[0]?.assigned_permissions || []);
    user.role_assignments_embedded = [{ ...normalized, assigned_permissions: existingPerms }];
  } else {
    // Replace the existing assignment for this role if found so changing a user's
    // assigned branch does not leave a stale branch entry behind (e.g. Unit 2 + Main).
    const existingIndex = user.role_assignments_embedded.findIndex(
      (entry) => entry.role_name === normalized.role_name
    );

    if (existingIndex >= 0) {
      user.role_assignments_embedded[existingIndex].branch_id = normalized.branch_id;
      user.role_assignments_embedded[existingIndex].branch_scope = normalized.branch_scope;
      user.role_assignments_embedded[existingIndex].assigned_permissions =
        normalized.assigned_permissions;
    } else {
      user.role_assignments_embedded.push(normalized);
    }
  }

  user.markModified('role_assignments_embedded');
  await user.save();
  return user.toJSON();
};

export const revealUserPasswordService = async (tenantId, userId, authContext) => {
  if (!authContext?.is_tenant_admin) {
    throw new ApiError(403, 'Only Tenant Administrators are authorized to reveal user passwords.');
  }

  const user = await User.findOne({
    tenant_id: tenantId,
    user_id: userId,
  }).select('+password_enc');

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  if (!user.password_enc) {
    return {
      user_id: user.user_id,
      email: user.email,
      has_recoverable_password: false,
      password: null,
    };
  }

  let decrypted;
  try {
    decrypted = decryptCredential(user.password_enc);
  } catch {
    return {
      user_id: user.user_id,
      email: user.email,
      has_recoverable_password: false,
      password: null,
      message: 'Encrypted with a different key. Set a new password below to re-sync.',
    };
  }

  return {
    user_id: user.user_id,
    email: user.email,
    has_recoverable_password: true,
    password: decrypted,
  };
};

export const deleteUserService = async (tenantId, userId, actorUserId) => {
  if (userId === actorUserId) {
    throw new ApiError(400, 'You cannot delete your own account.');
  }

  const user = await User.findOne({ tenant_id: tenantId, user_id: userId });
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const targetIsAdmin = (user.role_assignments_embedded || []).some(
    (r) => r.role_name === ROLES.TENANT_ADMIN
  );
  if (targetIsAdmin) {
    const adminCount = await User.countDocuments({
      tenant_id: tenantId,
      'role_assignments_embedded.role_name': ROLES.TENANT_ADMIN,
    });
    if (adminCount <= 1) {
      throw new ApiError(409, 'Cannot delete the last Tenant Admin account.');
    }
  }

  await User.deleteOne({ tenant_id: tenantId, user_id: userId });
  return { user_id: userId, deleted: true };
};

export const removeRoleService = async (tenantId, userId, roleInput = {}) => {
  const user = await User.findOne({ tenant_id: tenantId, user_id: userId });
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const targetRole = String(roleInput.role_name || '').trim().toUpperCase();
  const targetBranch = roleInput.branch_id ? String(roleInput.branch_id).trim() : null;
  const targetScope = roleInput.branch_scope ? String(roleInput.branch_scope).trim().toUpperCase() : null;

  if (targetRole === ROLES.TENANT_ADMIN) {
    const adminCount = await User.countDocuments({
      tenant_id: tenantId,
      'role_assignments_embedded.role_name': ROLES.TENANT_ADMIN,
    });
    if (adminCount <= 1) {
      throw new ApiError(409, 'Cannot remove the Tenant Admin role from the last admin account.');
    }
  }

  const idx = (user.role_assignments_embedded || []).findIndex(
    (entry) =>
      entry.role_name === targetRole &&
      (targetBranch === null ? (entry.branch_id || null) === null : entry.branch_id === targetBranch) &&
      (!targetScope || entry.branch_scope === targetScope)
  );
  if (idx < 0) {
    throw new ApiError(404, 'Role assignment not found.');
  }

  user.role_assignments_embedded.splice(idx, 1);
  user.markModified('role_assignments_embedded');
  await user.save();
  return user.toJSON();
};
