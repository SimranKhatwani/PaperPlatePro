/**
 * @file Reporting, dashboard KPIs, and immutable audit log routes
 * All figures are aggregated live from MongoDB tenant-scoped collections.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/report.controller.js';
import { getTransactionTraceability } from '../controllers/traceability.controller.js';

const router = Router();
router.use(['/dashboard', '/reports', '/audit-logs', '/traceability'], authenticate, tenantAccess);

router.get('/dashboard', branchAccess({ required: false }), authorizePermission(PERMISSIONS.DASHBOARD_VIEW), ctrl.getDashboardSummary);
router.get('/reports/financial/:section', branchAccess({ required: false }), authorizePermission(PERMISSIONS.REPORTS_VIEW), ctrl.getFinancialReport);
router.get('/reports/:type', branchAccess({ required: false }), authorizePermission(PERMISSIONS.REPORTS_VIEW), ctrl.getReport);
router.get('/audit-logs', authorizePermission(PERMISSIONS.AUDIT_LOGS_VIEW), ctrl.listAuditLogs);
router.get('/traceability/:type/:id', branchAccess({ required: false }), getTransactionTraceability);

export default router;
