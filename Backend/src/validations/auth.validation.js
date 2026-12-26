/**
 * @file Zod validation schemas for authentication endpoints.
 */
import { z } from 'zod';

export const loginSchema = {
  body: z
    .object({
      email: z.string().trim().email('Valid email is required'),
      password: z.string().min(1, 'Password is required'),
      tenant_id: z.string().trim().min(1).optional(),
      tenant_email: z.string().trim().email().optional(),
    })
    .refine((data) => Boolean(data.tenant_id || data.tenant_email), {
      message: 'Either tenant_id or tenant_email is required.',
      path: ['tenant_id'],
    }),
};

export const changePasswordSchema = {
  body: z
    .object({
      current_password: z.string().min(1, 'Current password is required'),
      new_password: z
        .string()
        .min(8, 'New password must be at least 8 characters long')
        .max(128, 'New password is too long'),
    })
    .refine((data) => data.current_password !== data.new_password, {
      message: 'New password must be different from the current password.',
      path: ['new_password'],
    }),
};
