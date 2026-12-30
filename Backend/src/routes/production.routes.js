/**
 * @file Production workflow routes (/work-orders, /material-issues, /production-entries, /packaging)
 * Flow: Work Order -> Material Issue -> Production Entry -> Outbound QC -> Packaging -> FG Stock.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/production.controller.js';
import * as v from '../validations/erp.validation.js';

const router = Router();
router.use(['/work-orders', '/material-issues', '/production-entries', '/packaging'], authenticate, tenantAccess);

// Work Orders
router.post('/work-orders', validateRequest(v.createWorkOrderSchema), branchAccess(), authorizePermission(PERMISSIONS.WORK_ORDERS_CREATE), ctrl.createWorkOrder);
router.post('/work-orders/move-to-wip', validateRequest(v.moveToWipSchema), branchAccess(), authorizePermission(PERMISSIONS.WORK_ORDERS_CREATE), ctrl.moveToWip);
router.get('/work-orders', branchAccess({ required: false }), authorizePermission(PERMISSIONS.WORK_ORDERS_READ), ctrl.listWorkOrders);
router.get('/work-orders/:id', authorizePermission(PERMISSIONS.WORK_ORDERS_READ), ctrl.getWorkOrderById);

// Material Issues
router.post('/material-issues', validateRequest(v.createMaterialIssueSchema), branchAccess(), authorizePermission(PERMISSIONS.MATERIAL_ISSUES_CREATE), ctrl.createMaterialIssue);

// Production Entries
router.post('/production-entries', validateRequest(v.createProductionEntrySchema), branchAccess(), authorizePermission(PERMISSIONS.PRODUCTION_CREATE), ctrl.createProductionEntry);
router.post('/production-entries/send-to-qc', validateRequest(v.sendToOutboundQcSchema), branchAccess(), authorizePermission(PERMISSIONS.PRODUCTION_CREATE), ctrl.sendToOutboundQc);
router.get('/production-entries', branchAccess({ required: false }), authorizePermission(PERMISSIONS.PRODUCTION_READ), ctrl.listProductionEntries);

// Packaging
router.post('/packaging', validateRequest(v.createPackagingSchema), branchAccess(), authorizePermission(PERMISSIONS.PACKAGING_CREATE), ctrl.createPackaging);
router.get('/packaging', branchAccess({ required: false }), authorizePermission(PERMISSIONS.PACKAGING_READ), ctrl.listPackaging);

export default router;
