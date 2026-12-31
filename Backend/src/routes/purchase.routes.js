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
router.use(['/purchase-orders', '/grns'], authenticate, tenantAccess);

// Purchase Orders
router.post('/purchase-orders', validateRequest(v.createPoSchema), branchAccess(), authorizePermission(PERMISSIONS.PURCHASE_ORDERS_CREATE), ctrl.createPurchaseOrder);
router.get('/purchase-orders', branchAccess({ required: false }), authorizePermission(PERMISSIONS.PURCHASE_ORDERS_READ), ctrl.listPurchaseOrders);
router.get('/purchase-orders/:id', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_READ), ctrl.getPurchaseOrderById);
router.put('/purchase-orders/:id', validateRequest(v.updatePoSchema), authorizePermission(PERMISSIONS.PURCHASE_ORDERS_UPDATE), ctrl.updatePurchaseOrder);
router.post('/purchase-orders/:id/approve', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_APPROVE), ctrl.approvePurchaseOrder);
router.post('/purchase-orders/:id/cancel', authorizePermission(PERMISSIONS.PURCHASE_ORDERS_CANCEL), ctrl.cancelPurchaseOrder);

// GRN
router.post('/grns', validateRequest(v.createGrnSchema), branchAccess(), authorizePermission(PERMISSIONS.GRN_CREATE), ctrl.createGrn);
router.get('/grns', branchAccess({ required: false }), authorizePermission(PERMISSIONS.GRN_READ), ctrl.listGrns);
router.get('/grns/:id', authorizePermission(PERMISSIONS.GRN_READ), ctrl.getGrnById);
router.post('/grns/:id/attachment', authorizePermission(PERMISSIONS.GRN_CREATE), ctrl.uploadGrnAttachment);
router.get('/grns/:id/attachment', authorizePermission(PERMISSIONS.GRN_READ), ctrl.downloadGrnAttachment);
router.delete('/grns/:id/attachment', authorizePermission(PERMISSIONS.GRN_CREATE), ctrl.removeGrnAttachment);

export default router;
