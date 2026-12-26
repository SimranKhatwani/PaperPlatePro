/**
 * @file Vehicle dispatch and delivery register routes (/api/v1/dispatches, /api/v1/deliveries)
 * All routes enforce authentication, tenant isolation, branch access, and RBAC permissions.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/dispatch.controller.js';
import * as v from '../validations/erp.validation.js';

const router = Router();
router.use(authenticate, tenantAccess);

// Vehicle Dispatch
router.post('/dispatches', authorizePermission(PERMISSIONS.DISPATCH_CREATE), validateRequest(v.createDispatchSchema), branchAccess(), ctrl.createDispatch);
router.get('/dispatches', authorizePermission(PERMISSIONS.DISPATCH_READ), ctrl.listDispatches);

// Delivery 
router.post('/deliveries', authorizePermission(PERMISSIONS.DELIVERY_CREATE), validateRequest(v.createDeliverySchema), branchAccess(), ctrl.createDelivery);
router.get('/deliveries', authorizePermission(PERMISSIONS.DELIVERY_READ), ctrl.listDeliveries);
router.patch('/deliveries/:id/status', authorizePermission(PERMISSIONS.DELIVERY_UPDATE), validateRequest(v.updateDeliveryStatusSchema), ctrl.updateDeliveryStatus);

export default router;
