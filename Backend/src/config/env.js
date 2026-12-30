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
  CREDENTIAL_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'CREDENTIAL_ENCRYPTION_KEY must be a 64-character hex string (32 bytes for AES-256-GCM)'),
  JWT_EXPIRES_IN: z.string().min(1).default('1d'),
  FRONTEND_URL: z.string().min(1, 'FRONTEND_URL is required'),
  REDIS_URL: z.string().optional(),
  SEED_DEMO_DATA: z
    .enum(['true', 'false'])
    .optional()
    .default('false'),
  SEED_TENANT_NAME: z.string().optional(),
  SEED_TENANT_CODE: z.string().optional(),
  SEED_TENANT_EMAIL: z.string().optional(),
  SEED_TENANT_PHONE: z.string().optional(),
  SEED_TENANT_GSTIN: z.string().optional(),
  SEED_TENANT_PAN: z.string().optional(),
  SEED_BRANCH_NAME: z.string().optional(),
  SEED_BRANCH_ADDRESS: z.string().optional(),
  SEED_ADMIN_NAME: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().optional(),
  SEED_ADMIN_PASSWORD: z.string().optional(),
  SUPERADMIN_NAME: z.string().optional(),
  SUPERADMIN_EMAIL: z.string().optional(),
  SUPERADMIN_PASSWORD: z.string().optional(),
  SUPERADMIN_SEED_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .default('false'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${details}`);
}

const data = parsed.data;

const parseAllowedOrigins = (rawFrontendUrl) => {
  const origins = rawFrontendUrl
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('FRONTEND_URL must contain at least one explicit origin.');
  }

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error(
        'Wildcard origin (*) is not allowed in FRONTEND_URL when CORS credentials are enabled.'
      );
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(origin);
    } catch {
      throw new Error(`Invalid origin URL in FRONTEND_URL: '${origin}'`);
    }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error(
        `Origin in FRONTEND_URL must use http or https: '${origin}'`
      );
    }
  }

  return Array.from(new Set(origins));
};

const DEFAULT_PRODUCTION_ORIGINS = [
  'https://paper-plate-pro.vercel.app',
];

export const env = {
  ...data,
  isProduction: data.NODE_ENV === 'production',
  isDevelopment: data.NODE_ENV === 'development',
  isTest: data.NODE_ENV === 'test',
  allowedOrigins: Array.from(new Set([
    ...parseAllowedOrigins(data.FRONTEND_URL),
    ...DEFAULT_PRODUCTION_ORIGINS,
  ])),
};
