/**
 * @file Platform Super Admin HTTP controllers.
 */
import { env } from '../config/env.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as platform from '../services/platform.service.js';

const getPlatformCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: env.isProduction ? 'strict' : 'lax',
  maxAge: 24 * 60 * 60 * 1000,
});

export const platformLogin = asyncHandler(async (req, res) => {
  const result = await platform.platformLoginService(req.body);
  res.cookie('platform_access_token', result.token, getPlatformCookieOptions());
  return ApiResponse.ok(res, 'Super Admin login successful.', result);
});

export const platformLogout = asyncHandler(async (_req, res) => {
  res.clearCookie('platform_access_token', {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'strict' : 'lax',
  });
  return ApiResponse.ok(res, 'Super Admin logged out.', null);
});

export const platformMe = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Super Admin session loaded.', await platform.getPlatformMeService(req.superAdmin.super_admin_id))
);

export const getPlatformDashboard = asyncHandler(async (_req, res) =>
  ApiResponse.ok(res, 'Platform dashboard fetched.', await platform.getPlatformDashboardService())
);

export const listPlatformTenants = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Tenants fetched.', await platform.listPlatformTenantsService(req.query))
);

export const createPlatformTenant = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Tenant workspace onboarded successfully.', await platform.createPlatformTenantService(req.body, req.superAdmin))
);

export const getPlatformTenantDetail = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Tenant detail fetched.', await platform.getPlatformTenantDetailService(req.params.id))
);

export const updateTenantStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Tenant status updated.', await platform.updateTenantStatusService(req.params.id, req.body.status, req.superAdmin))
);

export const listPlatformUsers = asyncHandler(async (_req, res) =>
  ApiResponse.ok(res, 'Platform users fetched.', await platform.listPlatformUsersService())
);

export const listAllTenantUsers = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'All tenant users fetched.', await platform.listAllTenantUsersService(req.query))
);

export const updateTenantUserStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Tenant user status updated.', await platform.updateTenantUserStatusService(req.params.id, req.body.status, req.superAdmin))
);

export const resetTenantUserPassword = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Tenant user password updated.', await platform.resetTenantUserPasswordService(req.params.id, req.body.password, req.superAdmin))
);

export const revealTenantUserPassword = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Credential lookup completed.', await platform.revealTenantUserPasswordService(req.params.id, req.superAdmin))
);

export const createPlatformUser = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Platform user created.', await platform.createPlatformUserService(req.body, req.superAdmin))
);

export const updatePlatformUserStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Platform user status updated.', await platform.updatePlatformUserStatusService(req.params.id, req.body.status, req.superAdmin))
);

export const listPlatformPlans = asyncHandler(async (_req, res) =>
  ApiResponse.ok(res, 'Plans fetched.', await platform.listPlatformPlansService())
);

export const createPlatformPlan = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Plan created.', await platform.createPlatformPlanService(req.body, req.superAdmin))
);

export const updatePlatformPlan = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Plan updated.', await platform.updatePlatformPlanService(req.params.id, req.body, req.superAdmin))
);

export const updatePlanStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Plan status updated.', await platform.updatePlanStatusService(req.params.id, req.body.status, req.superAdmin))
);

export const deletePlatformPlan = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Plan deleted.', await platform.deletePlatformPlanService(req.params.id, req.superAdmin))
);

export const listPlatformSubscriptions = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Subscriptions fetched.', await platform.listPlatformSubscriptionsService(req.query))
);

export const createPlatformSubscription = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Subscription created.', await platform.createPlatformSubscriptionService(req.body, req.superAdmin))
);

export const renewSubscription = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Subscription renewed.', await platform.renewSubscriptionService(req.params.id, req.body.months, req.superAdmin))
);

export const updateSubscriptionStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Subscription status updated.', await platform.updateSubscriptionStatusService(req.params.id, req.body.status, req.superAdmin, req.body.payment_status))
);

export const updateSubscriptionPaymentStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Subscription payment status updated.', await platform.updateSubscriptionPaymentStatusService(req.params.id, req.body.payment_status, req.superAdmin))
);

export const upgradeSubscription = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Subscription upgraded.', await platform.upgradeSubscriptionService(req.params.id, req.body, req.superAdmin))
);

export const listPlatformAuditLogs = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Platform audit logs fetched.', await platform.listPlatformAuditLogsService(req.query))
);
