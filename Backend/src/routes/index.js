/**
 * @file Root API v1 router aggregator mounted at /api/v1
 * Combines foundation routes and all ERP business module routers.
 */
import { Router } from 'express';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import tenantRoutes from './tenant.routes.js';
import branchRoutes from './branch.routes.js';
import masterDataRoutes from './masterData.routes.js';
import inventoryRoutes from './inventory.routes.js';
import purchaseRoutes from './purchase.routes.js';
import qcRoutes from './qc.routes.js';
import productionRoutes from './production.routes.js';
import salesRoutes from './sales.routes.js';
import financeRoutes from './finance.routes.js';
import dispatchRoutes from './dispatch.routes.js';
import reportRoutes from './report.routes.js';
import platformRoutes from './platform.routes.js';

const router = Router();

// Foundation routes
router.use('/platform', platformRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/tenants', tenantRoutes);
router.use('/branches', branchRoutes);

// ERP Business modules
router.use(masterDataRoutes);
router.use(inventoryRoutes);
router.use(purchaseRoutes);
router.use(qcRoutes);
router.use(productionRoutes);
router.use(salesRoutes);
router.use(financeRoutes);
router.use(dispatchRoutes);
router.use(reportRoutes);

export default router;
