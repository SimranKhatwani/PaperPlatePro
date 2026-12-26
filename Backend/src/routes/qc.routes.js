/**
 * @file Quality Control routes (/qc-inspections)
 * Handles both INBOUND QC (linked to GRN) and OUTBOUND QC (linked to ProductionEntry).
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import * as ctrl from '../controllers/qc.controller.js';
import * as v from '../validations/erp.validation.js';

const router = Router();
router.use('/qc-inspections', authenticate, tenantAccess);

router.post('/qc-inspections', validateRequest(v.createQcSchema), branchAccess(), authorizePermission(PERMISSIONS.QC_INSPECT), ctrl.createQcInspection);
router.get('/qc-inspections', branchAccess({ required: false }), authorizePermission(PERMISSIONS.QC_READ), ctrl.listQcInspections);
router.post('/qc-inspections/:id/approve', authorizePermission(PERMISSIONS.QC_APPROVE), ctrl.approveQcInspection);

export default router;
