/**
 * @file Tenant profile service
 * Retrieves tenant profile alongside its active subscription and plan details.
 */
import { Tenant } from '../models/Tenant.model.js';
import { Subscription } from '../models/Subscription.model.js';
import { Plan } from '../models/Plan.model.js';
import { ApiError } from '../utils/ApiError.js';

export const getCurrentTenantService = async (tenantId) => {
  const tenant = await Tenant.findOne({ tenant_id: tenantId });
  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  const subscription = await Subscription.findOne({
    tenant_id: tenantId,
    status: 'ACTIVE',
  }).sort({ end_date: -1 });

  let plan = null;
  if (subscription) {
    plan = await Plan.findOne({ plan_id: subscription.plan_id });
  }

  return {
    tenant: tenant.toJSON(),
    subscription: subscription ? subscription.toJSON() : null,
    plan: plan ? plan.toJSON() : null,
  };
};

export const updateCurrentTenantService = async (tenantId, payload) => {
  const tenant = await Tenant.findOne({ tenant_id: tenantId });
  if (!tenant) {
    throw new ApiError(404, 'Tenant not found.');
  }

  const allowedFields = ['business_name', 'phone', 'GSTIN', 'PAN'];
  for (const field of allowedFields) {
    if (payload[field] !== undefined) {
      tenant[field] = String(payload[field]).trim();
    }
  }

  await tenant.save();
  return tenant.toJSON();
};
