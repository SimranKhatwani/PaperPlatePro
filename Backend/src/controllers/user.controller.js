/**
 * @file User management controllers
 * Thin HTTP handlers for tenant-scoped user CRUD, status updates, and role assignments.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAudit } from '../services/auditLog.service.js';
import {
  assignRoleService,
  createUserService,
  deleteUserService,
  getUserByIdService,
  listUsersService,
  removeRoleService,
  revealUserPasswordService,
  updateUserService,
  updateUserStatusService,
} from '../services/user.service.js';

export const createUser = asyncHandler(async (req, res) => {
  const user = await createUserService(req.tenantId, req.body);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'CREATE',
    module: 'USER',
    recordId: user.user_id,
  });
  return ApiResponse.created(res, 'User created successfully.', user);
});

export const listUsers = asyncHandler(async (req, res) => {
  const users = await listUsersService(req.tenantId, req.query);
  return ApiResponse.ok(res, 'Users fetched successfully.', users);
});

export const getUserById = asyncHandler(async (req, res) => {
  const user = await getUserByIdService(req.tenantId, req.params.id);
  return ApiResponse.ok(res, 'User fetched successfully.', user);
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await updateUserService(req.tenantId, req.params.id, req.body);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'UPDATE',
    module: 'USER',
    recordId: user.user_id,
  });
  return ApiResponse.ok(res, 'User updated successfully.', user);
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await updateUserStatusService(
    req.tenantId,
    req.params.id,
    req.body.status,
    req.auth.user_id
  );
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'STATUS_UPDATE',
    module: 'USER',
    recordId: user.user_id,
  });
  return ApiResponse.ok(res, 'User status updated successfully.', user);
});

export const assignRole = asyncHandler(async (req, res) => {
  const user = await assignRoleService(req.tenantId, req.params.id, req.body);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'ASSIGN_ROLE_OR_PERMISSIONS',
    module: 'USER',
    recordId: user.user_id,
  });
  return ApiResponse.ok(res, 'Role assigned successfully.', user);
});

export const revealUserPassword = asyncHandler(async (req, res) => {
  const result = await revealUserPasswordService(req.tenantId, req.params.id, req.auth);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'PASSWORD_REVEAL',
    module: 'USER',
    recordId: req.params.id,
  });
  return ApiResponse.ok(res, 'Credential lookup completed.', result);
});

export const deleteUser = asyncHandler(async (req, res) => {
  const result = await deleteUserService(req.tenantId, req.params.id, req.auth.user_id);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'DELETE',
    module: 'USER',
    recordId: req.params.id,
  });
  return ApiResponse.ok(res, 'User deleted successfully.', result);
});

export const removeRole = asyncHandler(async (req, res) => {
  const user = await removeRoleService(req.tenantId, req.params.id, req.body);
  await logAudit({
    tenantId: req.tenantId,
    userId: req.auth.user_id,
    action: 'REMOVE_ROLE',
    module: 'USER',
    recordId: req.params.id,
  });
  return ApiResponse.ok(res, 'Role removed successfully.', user);
});
