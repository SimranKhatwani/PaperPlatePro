/**
 * @file Zod validation schemas for user management and embedded role assignments.
 */
import { z } from 'zod';
import { SYSTEM_ROLE_NAMES } from '../rbac/roles.js';
import { ALL_PERMISSIONS } from '../rbac/permissions.js';

const roleAssignmentInputSchema = z.object({
  role_name: z.enum(SYSTEM_ROLE_NAMES),
  branch_id: z.string().trim().min(1).nullable().optional(),
  branch_scope: z.enum(['ALL', 'ASSIGNED']).optional(),
  assigned_permissions: z.array(z.enum(ALL_PERMISSIONS)).optional(),
});

export const createUserSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
    email: z.string().trim().email('Valid email is required'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long')
      .max(128),
    status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
    role_assignments_embedded: z.array(roleAssignmentInputSchema).optional(),
  }),
};

export const updateUserSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'User ID is required'),
  }),
  body: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      email: z.string().trim().email().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update.',
    }),
};

export const updateUserStatusSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'User ID is required'),
  }),
  body: z.object({
    status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']),
  }),
};

export const assignRoleSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'User ID is required'),
  }),
  body: roleAssignmentInputSchema,
};

export const userIdParamSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'User ID is required'),
  }),
};
