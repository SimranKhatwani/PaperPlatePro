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
router.use(['/stock-locations', '/inventory', '/stock-ledger', '/rolls'], authenticate, tenantAccess);

// Stock Locations
router.post('/stock-locations', validateRequest(v.createLocationSchema), branchAccess(), authorizePermission(PERMISSIONS.INVENTORY_LOCATIONS_MANAGE), ctrl.createStockLocation);
router.get('/stock-locations', branchAccess({ required: false }), authorizePermission(PERMISSIONS.INVENTORY_VIEW), ctrl.listStockLocations);
router.put('/stock-locations/:id', validateRequest(v.updateLocationSchema), authorizePermission(PERMISSIONS.INVENTORY_LOCATIONS_MANAGE), ctrl.updateStockLocation);
router.delete('/stock-locations/:id', authorizePermission(PERMISSIONS.INVENTORY_LOCATIONS_MANAGE), ctrl.deleteStockLocation);
router.get('/inventory/summary', branchAccess({ required: false }), authorizePermission(PERMISSIONS.INVENTORY_VIEW), ctrl.getLocationStockSummary);

// Stock Ledger, Transfers & Adjustments
router.get('/stock-ledger', branchAccess({ required: false }), authorizePermission(PERMISSIONS.INVENTORY_VIEW), ctrl.listStockLedger);
router.post('/inventory/transfer', validateRequest(v.transferStockSchema), branchAccess(), authorizePermission(PERMISSIONS.INVENTORY_TRANSFER), ctrl.transferStock);
router.post('/inventory/adjust', validateRequest(v.adjustStockSchema), branchAccess(), authorizePermission(PERMISSIONS.INVENTORY_ADJUST), ctrl.adjustStock);

// Roll Traceability
router.post('/rolls', branchAccess(), authorizePermission(PERMISSIONS.INVENTORY_ADJUST), ctrl.createRoll);
router.get('/rolls', branchAccess({ required: false }), authorizePermission(PERMISSIONS.ROLL_TRACEABILITY_VIEW), ctrl.listRolls);
router.get('/rolls/:id', authorizePermission(PERMISSIONS.ROLL_TRACEABILITY_VIEW), ctrl.getRollDetail);
router.put('/rolls/:id', authorizePermission(PERMISSIONS.INVENTORY_ADJUST), ctrl.updateRoll);
router.delete('/rolls/:id', authorizePermission(PERMISSIONS.INVENTORY_ADJUST), ctrl.deleteRoll);

export default router;
