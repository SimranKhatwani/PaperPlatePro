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
router.use(authenticate, tenantAccess);

// Work Orders
router.post('/work-orders', authorizePermission(PERMISSIONS.WORK_ORDERS_CREATE), validateRequest(v.createWorkOrderSchema), branchAccess(), ctrl.createWorkOrder);
router.get('/work-orders', authorizePermission(PERMISSIONS.WORK_ORDERS_READ), ctrl.listWorkOrders);
router.get('/work-orders/:id', authorizePermission(PERMISSIONS.WORK_ORDERS_READ), ctrl.getWorkOrderById);

// Material Issues
router.post('/material-issues', authorizePermission(PERMISSIONS.MATERIAL_ISSUES_CREATE), validateRequest(v.createMaterialIssueSchema), branchAccess(), ctrl.createMaterialIssue);

// Production Entries
router.post('/production-entries', authorizePermission(PERMISSIONS.PRODUCTION_CREATE), validateRequest(v.createProductionEntrySchema), branchAccess(), ctrl.createProductionEntry);
router.get('/production-entries', authorizePermission(PERMISSIONS.PRODUCTION_READ), ctrl.listProductionEntries);

// Packaging
router.post('/packaging', authorizePermission(PERMISSIONS.PACKAGING_CREATE), validateRequest(v.createPackagingSchema), branchAccess(), ctrl.createPackaging);
router.get('/packaging', authorizePermission(PERMISSIONS.PACKAGING_READ), ctrl.listPackaging);

export default router;
