/**
 * @file Tenant controllers
 * Handles fetching and updating the authenticated tenant's own profile.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  getCurrentTenantService,
  updateCurrentTenantService,
} from '../services/tenant.service.js';

export const getCurrentTenant = asyncHandler(async (req, res) => {
  const data = await getCurrentTenantService(req.tenantId);
  return ApiResponse.ok(res, 'Tenant profile fetched successfully.', data);
});

export const updateCurrentTenant = asyncHandler(async (req, res) => {
  const tenant = await updateCurrentTenantService(req.tenantId, req.body);
  return ApiResponse.ok(res, 'Tenant profile updated successfully.', tenant);
});
