/**
 * @file Master data routes (/customers, /suppliers, /raw-materials, /finished-goods)
 * Includes embedded BOM component management for finished goods.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/masterData.controller.js';
import * as v from '../validations/erp.validation.js';

const router = Router();
router.use(['/customers', '/suppliers', '/raw-materials', '/finished-goods'], authenticate, tenantAccess);

// Customers
router.post('/customers', authorizePermission(PERMISSIONS.CUSTOMERS_CREATE), validateRequest(v.createCustomerSchema), ctrl.createCustomer);
router.get('/customers', authorizePermission(PERMISSIONS.CUSTOMERS_READ), ctrl.listCustomers);
router.get('/customers/:id', authorizePermission(PERMISSIONS.CUSTOMERS_READ), ctrl.getCustomerById);
router.get('/customers/:id/history', authorizePermission(PERMISSIONS.CUSTOMERS_READ), ctrl.getCustomerHistory);
router.put('/customers/:id', authorizePermission(PERMISSIONS.CUSTOMERS_UPDATE), validateRequest(v.updateCustomerSchema), ctrl.updateCustomer);
router.patch('/customers/:id/status', authorizePermission(PERMISSIONS.CUSTOMERS_UPDATE), validateRequest(v.statusActiveInactiveSchema), ctrl.updateCustomerStatus);
router.delete('/customers/:id', authorizePermission(PERMISSIONS.CUSTOMERS_DELETE), ctrl.deleteCustomer);

// Suppliers
router.post('/suppliers', authorizePermission(PERMISSIONS.SUPPLIERS_CREATE), validateRequest(v.createSupplierSchema), ctrl.createSupplier);
router.get('/suppliers', authorizePermission(PERMISSIONS.SUPPLIERS_READ), ctrl.listSuppliers);
router.get('/suppliers/:id', authorizePermission(PERMISSIONS.SUPPLIERS_READ), ctrl.getSupplierById);
router.get('/suppliers/:id/history', authorizePermission(PERMISSIONS.SUPPLIERS_READ), ctrl.getSupplierHistory);
router.put('/suppliers/:id', authorizePermission(PERMISSIONS.SUPPLIERS_UPDATE), validateRequest(v.updateSupplierSchema), ctrl.updateSupplier);
router.patch('/suppliers/:id/status', authorizePermission(PERMISSIONS.SUPPLIERS_UPDATE), validateRequest(v.statusActiveInactiveSchema), ctrl.updateSupplierStatus);
router.delete('/suppliers/:id', authorizePermission(PERMISSIONS.SUPPLIERS_DELETE), ctrl.deleteSupplier);

// Raw Materials
router.post('/raw-materials', authorizePermission(PERMISSIONS.RAW_MATERIALS_CREATE), validateRequest(v.createRawMaterialSchema), ctrl.createRawMaterial);
router.get('/raw-materials', authorizePermission(PERMISSIONS.RAW_MATERIALS_READ), ctrl.listRawMaterials);
router.get('/raw-materials/:id', authorizePermission(PERMISSIONS.RAW_MATERIALS_READ), ctrl.getRawMaterialById);
router.put('/raw-materials/:id', authorizePermission(PERMISSIONS.RAW_MATERIALS_UPDATE), validateRequest(v.updateRawMaterialSchema), ctrl.updateRawMaterial);
router.delete('/raw-materials/:id', authorizePermission(PERMISSIONS.RAW_MATERIALS_DELETE), ctrl.deleteRawMaterial);

// Finished Goods & Embedded BOM
router.post('/finished-goods', authorizePermission(PERMISSIONS.FINISHED_GOODS_CREATE), validateRequest(v.createFinishedGoodSchema), ctrl.createFinishedGood);
router.get('/finished-goods', authorizePermission(PERMISSIONS.FINISHED_GOODS_READ), ctrl.listFinishedGoods);
router.get('/finished-goods/:id', authorizePermission(PERMISSIONS.FINISHED_GOODS_READ), ctrl.getFinishedGoodById);
router.put('/finished-goods/:id', authorizePermission(PERMISSIONS.FINISHED_GOODS_UPDATE), validateRequest(v.updateFinishedGoodSchema), ctrl.updateFinishedGood);
router.delete('/finished-goods/:id', authorizePermission(PERMISSIONS.FINISHED_GOODS_DELETE), ctrl.deleteFinishedGood);
router.post('/finished-goods/:id/bom', authorizePermission(PERMISSIONS.FINISHED_GOODS_UPDATE), validateRequest(v.upsertBomSchema), ctrl.upsertBomComponent);
router.delete('/finished-goods/:id/bom/:materialId', authorizePermission(PERMISSIONS.FINISHED_GOODS_UPDATE), ctrl.removeBomComponent);

export default router;
