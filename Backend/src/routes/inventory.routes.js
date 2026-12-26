/**
 * @file Inventory, stock locations, stock ledger, transfers, and roll traceability routes
 * All stock mutations go through the immutable STOCK_LEDGER service with negative-stock guards.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/inventory.controller.js';
import * as v from '../validations/erp.validation.js';

const router = Router();
router.use(authenticate, tenantAccess);

// Stock Locations
router.post('/stock-locations', authorizePermission(PERMISSIONS.INVENTORY_LOCATIONS_MANAGE), validateRequest(v.createLocationSchema), branchAccess(), ctrl.createStockLocation);
router.get('/stock-locations', authorizePermission(PERMISSIONS.INVENTORY_VIEW), ctrl.listStockLocations);
router.put('/stock-locations/:id', authorizePermission(PERMISSIONS.INVENTORY_LOCATIONS_MANAGE), ctrl.updateStockLocation);
router.get('/inventory/summary', authorizePermission(PERMISSIONS.INVENTORY_VIEW), ctrl.getLocationStockSummary);

// Stock Ledger, Transfers & Adjustments
router.get('/stock-ledger', authorizePermission(PERMISSIONS.INVENTORY_VIEW), ctrl.listStockLedger);
router.post('/inventory/transfer', authorizePermission(PERMISSIONS.INVENTORY_TRANSFER), validateRequest(v.transferStockSchema), branchAccess(), ctrl.transferStock);
router.post('/inventory/adjust', authorizePermission(PERMISSIONS.INVENTORY_ADJUST), validateRequest(v.adjustStockSchema), branchAccess(), ctrl.adjustStock);

// Roll Traceability
router.get('/rolls', authorizePermission(PERMISSIONS.ROLL_TRACEABILITY_VIEW), ctrl.listRolls);
router.get('/rolls/:id', authorizePermission(PERMISSIONS.ROLL_TRACEABILITY_VIEW), ctrl.getRollDetail);

export default router;
