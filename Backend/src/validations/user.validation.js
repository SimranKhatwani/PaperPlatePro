/**
 * @file Zod validation schemas for user management and embedded role assignments.
 */
import { z } from 'zod';
import { ALL_PERMISSIONS } from '../rbac/permissions.js';

const tenDigitPhone = z
  .string()
  .trim()
  .regex(/^\d{10}$/, 'Phone number must be exactly 10 digits.')
  .or(z.literal(''));

const roleAssignmentInputSchema = z.object({
  role_name: z
    .string()
    .trim()
    .min(2, 'Role name must be at least 2 characters')
    .max(50, 'Role name must be at most 50 characters')
    .transform((v) => v.toUpperCase().replace(/\s+/g, '_')),
  branch_id: z.string().trim().min(1).nullable().optional(),
  branch_scope: z.enum(['ALL', 'ASSIGNED']).optional(),
  assigned_permissions: z.array(z.enum(ALL_PERMISSIONS)).optional(),
});

export const createUserSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
    email: z.string().trim().email('Valid email is required'),
    phone: tenDigitPhone.optional(),
    address: z.string().trim().max(300).optional(),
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
      phone: tenDigitPhone.optional(),
      address: z.string().trim().max(300).optional(),
      password: z.string().min(8, 'Password must be at least 8 characters long').max(128).optional(),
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
  body: roleAssignmentInputSchema.extend({
    replace_all: z.boolean().optional(),
  }),
};

export const userIdParamSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'User ID is required'),
  }),
};
