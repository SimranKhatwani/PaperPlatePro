/**
 * @file User management controllers
 * Thin HTTP handlers for tenant-scoped user CRUD, status updates, and role assignments.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  assignRoleService,
  createUserService,
  getUserByIdService,
  listUsersService,
  updateUserService,
  updateUserStatusService,
} from '../services/user.service.js';

export const createUser = asyncHandler(async (req, res) => {
  const user = await createUserService(req.tenantId, req.body);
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
  return ApiResponse.ok(res, 'User updated successfully.', user);
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await updateUserStatusService(
    req.tenantId,
    req.params.id,
    req.body.status,
    req.auth.user_id
  );
  return ApiResponse.ok(res, 'User status updated successfully.', user);
});

export const assignRole = asyncHandler(async (req, res) => {
  const user = await assignRoleService(req.tenantId, req.params.id, req.body);
  return ApiResponse.ok(res, 'Role assigned successfully.', user);
});
