/**
 * @file Reporting, dashboard KPIs, and immutable audit log routes
 * All figures are aggregated live from MongoDB tenant-scoped collections.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/report.controller.js';

const router = Router();
router.use(authenticate, tenantAccess);

router.get('/dashboard', authorizePermission(PERMISSIONS.DASHBOARD_VIEW), ctrl.getDashboardSummary);
router.get('/reports/:type', authorizePermission(PERMISSIONS.REPORTS_VIEW), ctrl.getReport);
router.get('/audit-logs', authorizePermission(PERMISSIONS.AUDIT_LOGS_VIEW), ctrl.listAuditLogs);

export default router;
