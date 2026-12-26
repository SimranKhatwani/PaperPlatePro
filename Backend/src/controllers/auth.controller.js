/**
 * @file Authentication controllers
 * Thin HTTP layer delegating login, logout, session lookup, and password updates to auth.service.js.
 */
import { env } from '../config/env.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  changePasswordService,
  getMeService,
  loginService,
} from '../services/auth.service.js';

const getCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: env.isProduction ? 'strict' : 'lax',
  maxAge: 24 * 60 * 60 * 1000,
});

export const login = asyncHandler(async (req, res) => {
  const result = await loginService(req.body);
  res.cookie('access_token', result.token, getCookieOptions());
  return ApiResponse.ok(res, 'Login successful.', result);
});

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie('access_token', {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'strict' : 'lax',
  });
  return ApiResponse.ok(res, 'Logout successful.', null);
});

export const getMe = asyncHandler(async (req, res) => {
  const session = await getMeService(req.auth);
  return ApiResponse.ok(res, 'Authenticated session loaded.', session);
});

export const changePassword = asyncHandler(async (req, res) => {
  const result = await changePasswordService({
    userId: req.auth.user_id,
    tenantId: req.auth.tenant_id,
    currentPassword: req.body.current_password,
    newPassword: req.body.new_password,
  });
  return ApiResponse.ok(res, 'Password changed successfully.', result);
});
