/**
 * @file Sales routes (/sales-orders, /sales-invoices)
 * Supports order lifecycle and GST-compliant invoice generation (CGST/SGST vs IGST).
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/sales.controller.js';
import * as v from '../validations/erp.validation.js';

const router = Router();
router.use(['/sales-orders', '/sales-invoices'], authenticate, tenantAccess);

// Sales Orders
router.post('/sales-orders', validateRequest(v.createSalesOrderSchema), branchAccess(), authorizePermission(PERMISSIONS.SALES_ORDERS_CREATE), ctrl.createSalesOrder);
router.get('/sales-orders', branchAccess({ required: false }), authorizePermission(PERMISSIONS.SALES_ORDERS_READ), ctrl.listSalesOrders);
router.get('/sales-orders/:id', authorizePermission(PERMISSIONS.SALES_ORDERS_READ), ctrl.getSalesOrderById);
router.put('/sales-orders/:id', validateRequest(v.updateSalesOrderSchema), authorizePermission(PERMISSIONS.SALES_ORDERS_CREATE), ctrl.updateSalesOrder);
router.post('/sales-orders/:id/confirm', authorizePermission(PERMISSIONS.SALES_ORDERS_APPROVE), ctrl.confirmSalesOrder);
router.post('/sales-orders/:id/cancel', authorizePermission(PERMISSIONS.SALES_ORDERS_CANCEL), ctrl.cancelSalesOrder);

// Sales Invoices
router.post('/sales-invoices', validateRequest(v.createSalesInvoiceSchema), branchAccess(), authorizePermission(PERMISSIONS.INVOICES_CREATE), ctrl.createSalesInvoice);
router.get('/sales-invoices', branchAccess({ required: false }), authorizePermission(PERMISSIONS.INVOICES_READ), ctrl.listSalesInvoices);
router.get('/sales-invoices/:id', authorizePermission(PERMISSIONS.INVOICES_READ), ctrl.getSalesInvoiceById);
router.post('/sales-invoices/:id/post', authorizePermission(PERMISSIONS.INVOICES_POST), ctrl.postSalesInvoice);
router.post('/sales-invoices/:id/cancel', authorizePermission(PERMISSIONS.INVOICES_CANCEL), ctrl.cancelSalesInvoice);

export default router;
