/**
 * @file Environment variable loader & Zod startup validator
 * Fails fast on boot if required secrets or configuration values are missing/invalid.
 */
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().min(1).default('1d'),
  FRONTEND_URL: z.string().min(1, 'FRONTEND_URL is required'),
  SEED_DEMO_DATA: z
    .enum(['true', 'false'])
    .optional()
    .default('false'),
  SEED_TENANT_NAME: z.string().optional(),
  SEED_TENANT_EMAIL: z.string().optional(),
  SEED_TENANT_PHONE: z.string().optional(),
  SEED_TENANT_GSTIN: z.string().optional(),
  SEED_TENANT_PAN: z.string().optional(),
  SEED_BRANCH_NAME: z.string().optional(),
  SEED_BRANCH_ADDRESS: z.string().optional(),
  SEED_ADMIN_NAME: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().optional(),
  SEED_ADMIN_PASSWORD: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${details}`);
}

const data = parsed.data;

export const env = {
  ...data,
  isProduction: data.NODE_ENV === 'production',
  isDevelopment: data.NODE_ENV === 'development',
  isTest: data.NODE_ENV === 'test',
  allowedOrigins: data.FRONTEND_URL.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
};
