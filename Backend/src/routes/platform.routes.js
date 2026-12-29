/**
 * @file Platform Super Admin routes (/api/v1/platform/*)
 * Strictly isolated from tenant ERP routes. Every management route requires authenticateSuperAdmin.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticateSuperAdmin } from '../middleware/authenticateSuperAdmin.js';
import { validateRequest } from '../middleware/validateRequest.js';
import * as ctrl from '../controllers/platform.controller.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, statusCode: 429, message: 'Too many login attempts.' },
});

const loginSchema = { body: z.object({ email: z.string().trim().email(), password: z.string().min(1) }) };
const createAdminSchema = { body: z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email(), password: z.string().min(10).max(128) }) };
const statusTenantSchema = { body: z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']) }) };
const statusActiveSchema = { body: z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) }) };
const statusSubSchema = { body: z.object({ status: z.enum(['ACTIVE', 'PENDING', 'EXPIRED', 'CANCELLED']) }) };
const createPlanSchema = {
  body: z.object({
    plan_id: z.string().trim().optional(),
    plan_name: z.string().trim().min(2).max(80),
    branch_limit: z.coerce.number().int().positive(),
    user_limit: z.coerce.number().int().positive(),
    price: z.coerce.number().min(0),
    billing_cycle: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  }),
};
const updatePlanSchema = {
  body: z.object({
    plan_name: z.string().trim().min(2).max(80).optional(),
    branch_limit: z.coerce.number().int().positive().optional(),
    user_limit: z.coerce.number().int().positive().optional(),
    price: z.coerce.number().min(0).optional(),
    billing_cycle: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']).optional(),
  }),
};
const createSubSchema = {
  body: z.object({
    tenant_id: z.string().trim().min(1),
    plan_id: z.string().trim().min(1),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    status: z.enum(['ACTIVE', 'PENDING']).optional(),
  }),
};
const renewSubSchema = { body: z.object({ months: z.coerce.number().int().min(1).max(60) }) };

// Public auth endpoints (no registration endpoint exposed!)
router.post('/auth/login', loginLimiter, validateRequest(loginSchema), ctrl.platformLogin);
router.post('/auth/logout', ctrl.platformLogout);

// Protected Super Admin endpoints
router.use(authenticateSuperAdmin);

router.get('/auth/me', ctrl.platformMe);
router.get('/dashboard', ctrl.getPlatformDashboard);

router.get('/tenants', ctrl.listPlatformTenants);
router.get('/tenants/:id', ctrl.getPlatformTenantDetail);
router.patch('/tenants/:id/status', validateRequest(statusTenantSchema), ctrl.updateTenantStatus);

router.get('/users', ctrl.listPlatformUsers);
router.get('/tenant-users', ctrl.listAllTenantUsers);
router.post('/users', validateRequest(createAdminSchema), ctrl.createPlatformUser);
router.patch('/users/:id/status', validateRequest(statusActiveSchema), ctrl.updatePlatformUserStatus);

router.get('/plans', ctrl.listPlatformPlans);
router.post('/plans', validateRequest(createPlanSchema), ctrl.createPlatformPlan);
router.put('/plans/:id', validateRequest(updatePlanSchema), ctrl.updatePlatformPlan);
router.patch('/plans/:id/status', validateRequest(statusActiveSchema), ctrl.updatePlanStatus);

router.get('/subscriptions', ctrl.listPlatformSubscriptions);
router.post('/subscriptions', validateRequest(createSubSchema), ctrl.createPlatformSubscription);
router.post('/subscriptions/:id/renew', validateRequest(renewSubSchema), ctrl.renewSubscription);
router.patch('/subscriptions/:id/status', validateRequest(statusSubSchema), ctrl.updateSubscriptionStatus);

router.get('/audit-logs', ctrl.listPlatformAuditLogs);

export default router;
