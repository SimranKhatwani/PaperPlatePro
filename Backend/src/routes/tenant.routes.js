/**
 * @file Tenant profile routes (/api/v1/tenants)
 * Scoped strictly to the authenticated user's tenant_id.
 */
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import {
  getCurrentTenant,
  updateCurrentTenant,
} from '../controllers/tenant.controller.js';

const updateTenantSchema = {
  body: z
    .object({
      business_name: z.string().trim().min(2).max(160).optional(),
      phone: z.string().trim().min(7).max(20).optional(),
      GSTIN: z.string().trim().max(20).optional(),
      PAN: z.string().trim().max(15).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update.',
    }),
};

const router = Router();

router.use(authenticate, tenantAccess);

router.get('/me', getCurrentTenant);
router.put(
  '/me',
  authorizePermission(PERMISSIONS.SETTINGS_MANAGE),
  validateRequest(updateTenantSchema),
  updateCurrentTenant
);

export default router;
