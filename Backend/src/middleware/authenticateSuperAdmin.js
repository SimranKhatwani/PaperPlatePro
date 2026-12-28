/**
 * @file Dedicated Platform Super Admin JWT authentication middleware.
 * Strictly rejects any tenant JWT or non-platform token.
 */
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { SuperAdmin } from '../models/SuperAdmin.model.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const PLATFORM_TOKEN_TYPE = 'PLATFORM_SUPER_ADMIN';
export const PLATFORM_TOKEN_AUDIENCE = 'paperplate-platform';
export const PLATFORM_TOKEN_ISSUER = 'paperplate-erp';

const extractPlatformToken = (req) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.platform_access_token) {
    return req.cookies.platform_access_token;
  }
  return null;
};

export const authenticateSuperAdmin = asyncHandler(async (req, _res, next) => {
  const token = extractPlatformToken(req);
  if (!token) {
    throw new ApiError(401, 'Super Admin authentication required.');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
      audience: PLATFORM_TOKEN_AUDIENCE,
      issuer: PLATFORM_TOKEN_ISSUER,
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new ApiError(401, 'Super Admin session expired. Please sign in again.');
    }
    throw new ApiError(401, 'Invalid Super Admin authentication token.');
  }

  if (
    payload?.token_type !== PLATFORM_TOKEN_TYPE ||
    !payload?.super_admin_id ||
    payload?.tenant_id
  ) {
    throw new ApiError(403, 'Forbidden: tenant tokens cannot access platform APIs.');
  }

  const admin = await SuperAdmin.findOne({
    super_admin_id: payload.super_admin_id,
  }).lean();

  if (!admin || admin.status !== 'ACTIVE') {
    throw new ApiError(403, 'Super Admin account is inactive or does not exist.');
  }

  req.superAdmin = {
    super_admin_id: admin.super_admin_id,
    name: admin.name,
    email: admin.email,
    status: admin.status,
  };

  next();
});
