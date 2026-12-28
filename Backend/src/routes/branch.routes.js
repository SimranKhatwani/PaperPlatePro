/**
 * @file Branch management routes (/api/v1/branches)
 * Enforces authentication, tenant isolation, branch-level access, and subscription branch limits.
 */
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { tenantAccess } from '../middleware/tenantAccess.js';
import { branchAccess } from '../middleware/branchAccess.js';
import { authorizePermission } from '../middleware/authorizePermission.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { PERMISSIONS } from '../rbac/permissions.js';
import {
  createBranch,
  deleteBranch,
  getBranchById,
  listBranches,
  updateBranch,
  updateBranchStatus,
} from '../controllers/branch.controller.js';

const createBranchSchema = {
  body: z.object({
    branch_name: z.string().trim().min(2).max(120),
    address: z.string().trim().min(3).max(300),
    GSTIN: z.string().trim().max(20).optional(),
    is_active: z.boolean().optional(),
  }),
};

const updateBranchSchema = {
  params: z.object({
    id: z.string().trim().min(1),
  }),
  body: z
    .object({
      branch_name: z.string().trim().min(2).max(120).optional(),
      address: z.string().trim().min(3).max(300).optional(),
      GSTIN: z.string().trim().max(20).optional(),
      is_active: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update.',
    }),
};

const updateBranchStatusSchema = {
  params: z.object({
    id: z.string().trim().min(1),
  }),
  body: z.object({
    is_active: z.boolean(),
  }),
};

const branchIdParamSchema = {
  params: z.object({
    id: z.string().trim().min(1),
  }),
};

const router = Router();

router.use(authenticate, tenantAccess);

router.post(
  '/',
  authorizePermission(PERMISSIONS.BRANCHES_MANAGE),
  validateRequest(createBranchSchema),
  createBranch
);

router.get('/', listBranches);

router.get(
  '/:id',
  validateRequest(branchIdParamSchema),
  branchAccess({ required: true, paramName: 'id' }),
  getBranchById
);

router.put(
  '/:id',
  authorizePermission(PERMISSIONS.BRANCHES_MANAGE),
  validateRequest(updateBranchSchema),
  branchAccess({ required: true, paramName: 'id' }),
  updateBranch
);

router.patch(
  '/:id/status',
  authorizePermission(PERMISSIONS.BRANCHES_MANAGE),
  validateRequest(updateBranchStatusSchema),
  branchAccess({ required: true, paramName: 'id' }),
  updateBranchStatus
);

router.delete(
  '/:id',
  authorizePermission(PERMISSIONS.BRANCHES_MANAGE),
  validateRequest(branchIdParamSchema),
  branchAccess({ required: true, paramName: 'id' }),
  deleteBranch
);

export default router;
