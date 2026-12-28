/**
 * @file Branch management service
 * Enforces tenant isolation, unique branch names per tenant, and active subscription branch_limit.
 */
import { Branch } from '../models/Branch.model.js';
import { Subscription } from '../models/Subscription.model.js';
import { Plan } from '../models/Plan.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';

const checkBranchSubscriptionLimit = async (tenantId) => {
  const subscription = await Subscription.findOne({
    tenant_id: tenantId,
    status: 'ACTIVE',
  })
    .sort({ end_date: -1 })
    .lean();

  if (!subscription) {
    throw new ApiError(
      403,
      'No active subscription found for this tenant. Cannot create branch.',
      null,
      'NO_ACTIVE_SUBSCRIPTION'
    );
  }

  if (subscription.end_date && new Date(subscription.end_date) < new Date()) {
    throw new ApiError(
      403,
      'Your subscription has expired. Renew to create additional branches.',
      null,
      'SUBSCRIPTION_EXPIRED'
    );
  }

  const plan = await Plan.findOne({
    plan_id: subscription.plan_id,
    status: 'ACTIVE',
  }).lean();

  if (!plan) {
    throw new ApiError(
      403,
      'Associated subscription plan is inactive or missing.',
      null,
      'PLAN_NOT_FOUND'
    );
  }

  const currentBranchCount = await Branch.countDocuments({
    tenant_id: tenantId,
    is_active: true,
  });

  if (currentBranchCount >= plan.branch_limit) {
    throw new ApiError(
      403,
      `Branch limit reached for plan '${plan.plan_name}' (${currentBranchCount}/${plan.branch_limit}). Upgrade your plan to add more branches.`,
      null,
      'BRANCH_LIMIT_EXCEEDED'
    );
  }

  return { subscription, plan, currentBranchCount };
};

export const createBranchService = async (tenantId, payload) => {
  await checkBranchSubscriptionLimit(tenantId);

  const normalizedName = payload.branch_name.trim();
  const existing = await Branch.findOne({
    tenant_id: tenantId,
    branch_name: normalizedName,
  }).lean();

  if (existing) {
    throw new ApiError(
      409,
      'A branch with this name already exists in your tenant.'
    );
  }

  const branch = await Branch.create({
    branch_id: generateId('BRN'),
    tenant_id: tenantId,
    branch_name: normalizedName,
    address: payload.address.trim(),
    GSTIN: payload.GSTIN ? payload.GSTIN.trim().toUpperCase() : '',
    is_active: payload.is_active !== undefined ? Boolean(payload.is_active) : true,
  });

  return branch.toJSON();
};

export const listBranchesService = async (authContext) => {
  const filter = { tenant_id: authContext.tenant_id };

  if (!authContext.is_tenant_admin && !authContext.branch_scope.allBranches) {
    filter.branch_id = { $in: authContext.branch_scope.branchIds };
  }

  const branches = await Branch.find(filter).sort({ createdAt: -1 });
  return branches.map((b) => b.toJSON());
};

export const getBranchByIdService = async (tenantId, branchId) => {
  const branch = await Branch.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
  });

  if (!branch) {
    throw new ApiError(404, 'Branch not found.');
  }

  return branch.toJSON();
};

export const updateBranchService = async (tenantId, branchId, payload) => {
  const branch = await Branch.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
  });

  if (!branch) {
    throw new ApiError(404, 'Branch not found.');
  }

  if (payload.branch_name !== undefined) {
    const normalizedName = payload.branch_name.trim();
    if (normalizedName !== branch.branch_name) {
      const duplicate = await Branch.findOne({
        tenant_id: tenantId,
        branch_name: normalizedName,
        branch_id: { $ne: branchId },
      }).lean();
      if (duplicate) {
        throw new ApiError(
          409,
          'Another branch with this name already exists in your tenant.'
        );
      }
      branch.branch_name = normalizedName;
    }
  }

  if (payload.address !== undefined) {
    branch.address = payload.address.trim();
  }

  if (payload.GSTIN !== undefined) {
    branch.GSTIN = payload.GSTIN.trim().toUpperCase();
  }

  if (payload.is_active !== undefined) {
    const nextActive = Boolean(payload.is_active);
    if (nextActive && !branch.is_active) {
      await checkBranchSubscriptionLimit(tenantId);
    }
    branch.is_active = nextActive;
  }

  await branch.save();
  return branch.toJSON();
};

export const updateBranchStatusService = async (tenantId, branchId, isActive) => {
  const branch = await Branch.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
  });

  if (!branch) {
    throw new ApiError(404, 'Branch not found.');
  }

  if (isActive && !branch.is_active) {
    await checkBranchSubscriptionLimit(tenantId);
  }

  branch.is_active = Boolean(isActive);
  await branch.save();
  return branch.toJSON();
};

export const deleteBranchService = async (tenantId, branchId) => {
  const branch = await Branch.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
  });

  if (!branch) {
    throw new ApiError(404, 'Branch not found.');
  }

  const totalBranches = await Branch.countDocuments({ tenant_id: tenantId });
  if (totalBranches <= 1) {
    throw new ApiError(
      400,
      'Cannot delete the only remaining branch in your tenant.'
    );
  }

  await Branch.deleteOne({ tenant_id: tenantId, branch_id: branchId });
  return { branch_id: branchId, deleted: true };
};
