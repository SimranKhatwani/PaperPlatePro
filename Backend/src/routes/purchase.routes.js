/**
 * @file Procurement routes (/purchase-orders, /grns)
 * GRN creation records received items and rolls as PENDING_QC until inbound QC approves stock.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/purchase.controller.js';
import * as v from '../validations/erp.validation.js';

const router = Router();
router.use(authenticate, tenantAccess);

// Purchase Orders
router.post('/purchase-orders', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_CREATE), validateRequest(v.createPoSchema), branchAccess(), ctrl.createPurchaseOrder);
router.get('/purchase-orders', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_READ), ctrl.listPurchaseOrders);
router.get('/purchase-orders/:id', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_READ), ctrl.getPurchaseOrderById);
router.put('/purchase-orders/:id', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_UPDATE), ctrl.updatePurchaseOrder);
router.post('/purchase-orders/:id/approve', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_APPROVE), ctrl.approvePurchaseOrder);
router.post('/purchase-orders/:id/cancel', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_CANCEL), ctrl.cancelPurchaseOrder);

// GRN
router.post('/grns', authorizePermission(PERMISSIONS.GRN_CREATE), validateRequest(v.createGrnSchema), branchAccess(), ctrl.createGrn);
router.get('/grns', authorizePermission(PERMISSIONS.GRN_READ), ctrl.listGrns);
router.get('/grns/:id', authorizePermission(PERMISSIONS.GRN_READ), ctrl.getGrnById);

export default router;
