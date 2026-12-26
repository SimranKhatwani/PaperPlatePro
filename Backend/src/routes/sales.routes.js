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
router.use(authenticate, tenantAccess);

// Sales Orders
router.post('/sales-orders', authorizePermission(PERMISSIONS.SALES_ORDERS_CREATE), validateRequest(v.createSalesOrderSchema), branchAccess(), ctrl.createSalesOrder);
router.get('/sales-orders', authorizePermission(PERMISSIONS.SALES_ORDERS_READ), ctrl.listSalesOrders);
router.get('/sales-orders/:id', authorizePermission(PERMISSIONS.SALES_ORDERS_READ), ctrl.getSalesOrderById);
router.post('/sales-orders/:id/confirm', authorizePermission(PERMISSIONS.SALES_ORDERS_APPROVE), ctrl.confirmSalesOrder);
router.post('/sales-orders/:id/cancel', authorizePermission(PERMISSIONS.SALES_ORDERS_CANCEL), ctrl.cancelSalesOrder);

// Sales Invoices
router.post('/sales-invoices', authorizePermission(PERMISSIONS.INVOICES_CREATE), validateRequest(v.createSalesInvoiceSchema), branchAccess(), ctrl.createSalesInvoice);
router.get('/sales-invoices', authorizePermission(PERMISSIONS.INVOICES_READ), ctrl.listSalesInvoices);
router.get('/sales-invoices/:id', authorizePermission(PERMISSIONS.INVOICES_READ), ctrl.getSalesInvoiceById);
router.post('/sales-invoices/:id/post', authorizePermission(PERMISSIONS.INVOICES_POST), ctrl.postSalesInvoice);
router.post('/sales-invoices/:id/cancel', authorizePermission(PERMISSIONS.INVOICES_CANCEL), ctrl.cancelSalesInvoice);

export default router;
