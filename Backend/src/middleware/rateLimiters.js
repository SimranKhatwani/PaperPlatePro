/**
 * @file Production-ready rate-limiting middleware for PaperFlow ERP.
 *
 * Limits:
 *  - General API (reads + standard browsing): 2000 req / 15 min per authenticated user (tenant-aware)
 *  - Write API (POST/PUT/PATCH/DELETE):        500 req / 15 min per authenticated user
 *  - Login endpoints:                           20 attempts / 15 min per IP
 *  - Password reset / change endpoints:         10 attempts / 1 hour per IP
 *
 * Note on multi-instance production scaling:
 *   When running behind a load balancer with multiple Node processes, set REDIS_URL
 *   and pass a shared `rate-limit-redis` store to `createLimiterStore()`.
 */
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

const extractIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
};

/**
 * Resolves a tenant + user-aware key so multiple employees behind one office IP
 * do not exhaust a single shared rate-limit bucket.
 * Falls back safely to client IP for unauthenticated or invalid-token requests.
 */
export const resolveUserOrIpKey = (req) => {
  try {
    if (req.auth?.user_id) {
      return `usr:${req.auth.tenant_id || 'na'}:${req.auth.user_id}`;
    }
    if (req.superAdmin?.super_admin_id) {
      return `sa:${req.superAdmin.super_admin_id}`;
    }

    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.cookies?.erp_token) {
      token = req.cookies.erp_token;
    } else if (req.cookies?.platform_token) {
      token = req.cookies.platform_token;
    }

    if (token) {
      const decoded = jwt.verify(token, env.JWT_SECRET);
      if (decoded?.user_id) {
        return `usr:${decoded.tenant_id || 'na'}:${decoded.user_id}`;
      }
      if (decoded?.super_admin_id) {
        return `sa:${decoded.super_admin_id}`;
      }
    }
  } catch {
    // Expired or invalid token falls back to IP-based limiting
  }

  return `ip:${extractIp(req)}`;
};

const createRateLimitHandler = (defaultMessage) => (req, res, _next, options) => {
  const resetTime = req.rateLimit?.resetTime;
  const retryAfterSeconds = resetTime
    ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
    : Math.max(1, Math.ceil(options.windowMs / 1000));

  res.setHeader('Retry-After', String(retryAfterSeconds));
  return res.status(429).json({
    success: false,
    statusCode: 429,
    code: 'RATE_LIMIT_EXCEEDED',
    message: defaultMessage,
    retryAfterSeconds,
  });
};

const isAuthRoute = (req) => {
  const url = req.originalUrl || req.url || '';
  return (
    url.startsWith('/api/v1/auth/login') ||
    url.startsWith('/api/v1/auth/change-password') ||
    url.startsWith('/api/v1/platform/auth/login')
  );
};

const isHealthOrPreflight = (req) => {
  if (req.method === 'OPTIONS') return true;
  const url = req.originalUrl || req.url || '';
  return url.startsWith('/api/v1/health');
};

// General API limiter: 2000 requests / 15 minutes per authenticated user (falls back to IP)
export const generalApiLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: resolveUserOrIpKey,
  skip: (req) => isHealthOrPreflight(req) || isAuthRoute(req),
  handler: createRateLimitHandler(
    'Too many API requests. Please wait a moment and try again.'
  ),
});

// Write API limiter: 500 mutations / 15 minutes per authenticated user
export const writeApiLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: resolveUserOrIpKey,
  skip: (req) =>
    isHealthOrPreflight(req) ||
    isAuthRoute(req) ||
    ['GET', 'HEAD'].includes(req.method),
  handler: createRateLimitHandler(
    'Too many create/update requests. Please slow down and try again shortly.'
  ),
});

// Login limiter: 20 attempts / 15 minutes per IP
export const loginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES_MS,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `login:${extractIp(req)}`,
  handler: createRateLimitHandler(
    'Too many login attempts from this IP. Please try again after 15 minutes.'
  ),
});

// Password reset / change limiter: 10 attempts / 1 hour per IP
export const passwordResetLimiter = rateLimit({
  windowMs: ONE_HOUR_MS,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `pwreset:${extractIp(req)}`,
  handler: createRateLimitHandler(
    'Too many password reset attempts from this IP. Please try again after 1 hour.'
  ),
});
