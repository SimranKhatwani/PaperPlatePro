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
router.use(['/dispatches', '/deliveries'], authenticate, tenantAccess);

// Vehicle Dispatch
router.post('/dispatches', validateRequest(v.createDispatchSchema), branchAccess(), authorizePermission(PERMISSIONS.DISPATCH_CREATE), ctrl.createDispatch);
router.get('/dispatches', branchAccess({ required: false }), authorizePermission(PERMISSIONS.DISPATCH_READ), ctrl.listDispatches);

// Delivery Register
router.post('/deliveries', validateRequest(v.createDeliverySchema), branchAccess(), authorizePermission(PERMISSIONS.DELIVERY_CREATE), ctrl.createDelivery);
router.get('/deliveries', branchAccess({ required: false }), authorizePermission(PERMISSIONS.DELIVERY_READ), ctrl.listDeliveries);
router.patch('/deliveries/:id/status', validateRequest(v.updateDeliveryStatusSchema), authorizePermission(PERMISSIONS.DELIVERY_UPDATE), ctrl.updateDeliveryStatus);

export default router;
