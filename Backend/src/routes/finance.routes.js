/**
 * @file Financial workflow routes (/api/v1/payments, /api/v1/returns, /api/v1/financial-adjustments)
 * Handles customer receipts, supplier payments, sales/purchase returns, and credit/debit adjustments.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as payCtrl from '../controllers/payment.controller.js';
import * as retCtrl from '../controllers/return.controller.js';
import * as adjCtrl from '../controllers/financialAdjustment.controller.js';
import * as v from '../validations/erp.validation.js';

const router = Router();
router.use(['/payments', '/returns', '/financial-adjustments'], authenticate, tenantAccess);

// Payments
router.post('/payments', validateRequest(v.createPaymentSchema), branchAccess(), authorizePermission(PERMISSIONS.PAYMENTS_CREATE), payCtrl.createPayment);
router.get('/payments', branchAccess({ required: false }), authorizePermission(PERMISSIONS.PAYMENTS_READ), payCtrl.listPayments);
router.post('/payments/:id/cancel', authorizePermission(PERMISSIONS.PAYMENTS_CANCEL), payCtrl.cancelPayment);

// Returns
router.post('/returns', validateRequest(v.createReturnSchema), branchAccess(), authorizePermission(PERMISSIONS.RETURNS_CREATE), retCtrl.createReturn);
router.get('/returns', branchAccess({ required: false }), authorizePermission(PERMISSIONS.RETURNS_READ), retCtrl.listReturns);
router.post('/returns/:id/approve', authorizePermission(PERMISSIONS.RETURNS_APPROVE), retCtrl.approveReturn);

// Financial Adjustments
router.post('/financial-adjustments', validateRequest(v.createFinancialAdjustmentSchema), branchAccess(), authorizePermission(PERMISSIONS.FINANCIAL_ADJUSTMENTS_CREATE), adjCtrl.createFinancialAdjustment);
router.get('/financial-adjustments', branchAccess({ required: false }), authorizePermission(PERMISSIONS.FINANCIAL_ADJUSTMENTS_READ), adjCtrl.listFinancialAdjustments);
router.post('/financial-adjustments/:id/post', authorizePermission(PERMISSIONS.FINANCIAL_ADJUSTMENTS_APPROVE), adjCtrl.postFinancialAdjustment);
router.post('/financial-adjustments/:id/cancel', authorizePermission(PERMISSIONS.FINANCIAL_ADJUSTMENTS_CANCEL), adjCtrl.cancelFinancialAdjustment);

export default router;
