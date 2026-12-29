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
const createTenantSchema = {
  body: z.object({
    tenant_id: z.string().trim().min(2, 'Tenant code is required').max(40),
    business_name: z.string().trim().min(2, 'Business name is required').max(160),
    owner_name: z.string().trim().min(2, 'Owner/Admin name is required').max(120),
    email: z.string().trim().email('Valid admin email is required'),
    phone: z.string().trim().regex(/^\d{10}$/, 'Phone number must be exactly 10 digits.'),
    password: z.string().min(8, 'Password must be at least 8 characters long').max(128),
    branch_code: z.string().trim().min(1).max(30).optional(),
    branch_name: z.string().trim().min(2).max(120).optional(),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    GSTIN: z.string().trim().max(15).optional(),
    PAN: z.string().trim().max(10).optional(),
    plan_id: z.string().trim().optional(),
    payment_status: z.enum(['PAID', 'PENDING', 'UNPAID']).optional(),
  }),
};
const statusTenantSchema = { body: z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']) }) };
const statusActiveSchema = { body: z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) }) };
const resetUserPasswordSchema = { body: z.object({ password: z.string().min(8, 'Password must be at least 8 characters').max(128) }) };
const statusSubSchema = {
  body: z.object({
    status: z.enum(['ACTIVE', 'PENDING', 'EXPIRED', 'CANCELLED']),
    payment_status: z.enum(['PAID', 'PENDING', 'UNPAID']).optional(),
  }),
};
const paymentSubSchema = {
  body: z.object({
    payment_status: z.enum(['PAID', 'PENDING', 'UNPAID']),
  }),
};
const upgradeSubSchema = {
  body: z.object({
    plan_id: z.string().trim().min(1),
    payment_status: z.enum(['PAID', 'PENDING', 'UNPAID']).optional(),
  }),
};
const createPlanSchema = {
  body: z.object({
    plan_id: z.string().trim().optional(),
    plan_name: z.string().trim().min(2).max(80),
    branch_limit: z.coerce.number().int().positive(),
    user_limit: z.coerce.number().int().positive(),
    price: z.coerce.number().min(0),
    billing_cycle: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']),
    description: z.string().trim().max(300).optional(),
    features: z.array(z.string().trim()).optional(),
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
    description: z.string().trim().max(300).optional(),
    features: z.array(z.string().trim()).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  }),
};
const createSubSchema = {
  body: z.object({
    tenant_id: z.string().trim().min(1),
    plan_id: z.string().trim().min(1),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    status: z.enum(['ACTIVE', 'PENDING']).optional(),
    payment_status: z.enum(['PAID', 'PENDING', 'UNPAID']).optional(),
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
router.post('/tenants', validateRequest(createTenantSchema), ctrl.createPlatformTenant);
router.get('/tenants/:id', ctrl.getPlatformTenantDetail);
router.patch('/tenants/:id/status', validateRequest(statusTenantSchema), ctrl.updateTenantStatus);

router.get('/users', ctrl.listPlatformUsers);
router.get('/tenant-users', ctrl.listAllTenantUsers);
router.patch('/tenant-users/:id/status', validateRequest(statusTenantSchema), ctrl.updateTenantUserStatus);
router.patch('/tenant-users/:id/password', validateRequest(resetUserPasswordSchema), ctrl.resetTenantUserPassword);
router.get('/tenant-users/:id/reveal-password', ctrl.revealTenantUserPassword);
router.post('/users', validateRequest(createAdminSchema), ctrl.createPlatformUser);
router.patch('/users/:id/status', validateRequest(statusActiveSchema), ctrl.updatePlatformUserStatus);

router.get('/plans', ctrl.listPlatformPlans);
router.post('/plans', validateRequest(createPlanSchema), ctrl.createPlatformPlan);
router.put('/plans/:id', validateRequest(updatePlanSchema), ctrl.updatePlatformPlan);
router.patch('/plans/:id/status', validateRequest(statusActiveSchema), ctrl.updatePlanStatus);
router.delete('/plans/:id', ctrl.deletePlatformPlan);

router.get('/subscriptions', ctrl.listPlatformSubscriptions);
router.post('/subscriptions', validateRequest(createSubSchema), ctrl.createPlatformSubscription);
router.post('/subscriptions/:id/renew', validateRequest(renewSubSchema), ctrl.renewSubscription);
router.post('/subscriptions/:id/upgrade', validateRequest(upgradeSubSchema), ctrl.upgradeSubscription);
router.patch('/subscriptions/:id/payment', validateRequest(paymentSubSchema), ctrl.updateSubscriptionPaymentStatus);
router.patch('/subscriptions/:id/status', validateRequest(statusSubSchema), ctrl.updateSubscriptionStatus);

router.get('/audit-logs', ctrl.listPlatformAuditLogs);

export default router;
