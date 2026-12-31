/**
 * @file User management and embedded role assignment routes (/api/v1/users)
 * Requires authentication, tenant isolation, and explicit users:* RBAC permissions.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import {
  assignRole,
  createUser,
  deleteUser,
  getUserById,
  listUsers,
  removeRole,
  revealUserPassword,
  updateUser,
  updateUserStatus,
} from '../controllers/user.controller.js';
import {
  assignRoleSchema,
  createUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  userIdParamSchema,
} from '../validations/user.validation.js';

const router = Router();

router.use(authenticate, tenantAccess);

router.post(
  '/',
  authorizePermission(PERMISSIONS.USERS_CREATE),
  validateRequest(createUserSchema),
  createUser
);

router.get('/', authorizePermission(PERMISSIONS.USERS_READ), listUsers);

router.get(
  '/:id',
  authorizePermission(PERMISSIONS.USERS_READ),
  validateRequest(userIdParamSchema),
  getUserById
);

router.put(
  '/:id',
  authorizePermission(PERMISSIONS.USERS_UPDATE),
  validateRequest(updateUserSchema),
  updateUser
);

router.patch(
  '/:id/status',
  authorizePermission(PERMISSIONS.USERS_UPDATE),
  validateRequest(updateUserStatusSchema),
  updateUserStatus
);

router.post(
  '/:id/assign-role',
  authorizePermission(PERMISSIONS.USERS_ASSIGN_ROLE),
  validateRequest(assignRoleSchema),
  assignRole
);

router.delete(
  '/:id/roles',
  authorizePermission(PERMISSIONS.USERS_ASSIGN_ROLE),
  validateRequest(userIdParamSchema),
  removeRole
);

router.delete(
  '/:id',
  authorizePermission(PERMISSIONS.USERS_UPDATE),
  validateRequest(userIdParamSchema),
  deleteUser
);

router.get(
  '/:id/reveal-password',
  authorizePermission(PERMISSIONS.USERS_UPDATE),
  validateRequest(userIdParamSchema),
  revealUserPassword
);

export default router;
