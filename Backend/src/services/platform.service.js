/**
 * @file Platform Super Admin service layer.
 * Manages independent Super Admin authentication, platform KPIs, tenants, platform users,
 * SaaS plans, subscriptions, and immutable platform audit logs.
 */
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { SuperAdmin } from '../models/SuperAdmin.model.js';
import { PlatformAuditLog } from '../models/PlatformAuditLog.model.js';
import { AuditLog } from '../models/AuditLog.model.js';
import { Tenant } from '../models/Tenant.model.js';
import { Branch } from '../models/Branch.model.js';
import { User } from '../models/User.model.js';
import { Plan } from '../models/Plan.model.js';
import { Subscription } from '../models/Subscription.model.js';
import {
  PLATFORM_TOKEN_AUDIENCE,
  PLATFORM_TOKEN_ISSUER,
  PLATFORM_TOKEN_TYPE,
} from '../middleware/authenticateSuperAdmin.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { escapeRegex, toNumber } from '../utils/pagination.js';
import { encryptCredential, decryptCredential } from '../utils/credentialCrypto.js';

const logPlatformAudit = async ({ actor, action, targetType, targetId, details = '' }) => {
  await PlatformAuditLog.create({
    log_id: generateId('PAL'),
    actor_id: actor.super_admin_id,
    actor_email: actor.email,
    action: String(action).toUpperCase(),
    target_type: String(targetType).toUpperCase(),
    target_id: String(targetId),
    details,
  });
};

const signPlatformToken = (admin) =>
  jwt.sign(
    {
      sub: admin.super_admin_id,
      super_admin_id: admin.super_admin_id,
      email: admin.email,
      token_type: PLATFORM_TOKEN_TYPE,
    },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: env.JWT_EXPIRES_IN,
      audience: PLATFORM_TOKEN_AUDIENCE,
      issuer: PLATFORM_TOKEN_ISSUER,
    }
  );

// ---------------- Auth ----------------
export const platformLoginService = async ({ email, password }) => {
  const normalizedEmail = String(email).trim().toLowerCase();
  const admin = await SuperAdmin.findOne({ email: normalizedEmail }).select('+password_hash');

  if (!admin || admin.status !== 'ACTIVE') {
    throw new ApiError(401, 'Invalid Super Admin credentials or inactive account.');
  }

  const valid = await admin.comparePassword(password);
  if (!valid) {
    throw new ApiError(401, 'Invalid Super Admin credentials.');
  }

  admin.last_login_at = new Date();
  await admin.save();

  const token = signPlatformToken(admin);
  await logPlatformAudit({
    actor: admin,
    action: 'LOGIN',
    targetType: 'SUPER_ADMIN',
    targetId: admin.super_admin_id,
    details: 'Platform Super Admin signed in.',
  });

  return { token, admin: admin.toJSON() };
};

export const getPlatformMeService = async (superAdminId) => {
  const admin = await SuperAdmin.findOne({ super_admin_id: superAdminId });
  if (!admin || admin.status !== 'ACTIVE') {
    throw new ApiError(403, 'Super Admin account inactive or not found.');
  }
  return admin.toJSON();
};

// ---------------- Dashboard ----------------
export const getPlatformDashboardService = async () => {
  const now = new Date();

  const [
    totalTenants,
    activeTenants,
    inactiveOrSuspendedTenants,
    activeSubscriptions,
    expiredSubscriptions,
    availablePlans,
    totalPlatformUsers,
    totalTenantUsers,
    monthlyGrowth,
    recentTenants,
    recentSubscriptions,
    recentPlatformAuditLogs,
    recentTenantAuditLogs,
    allTenants,
    allUsersBrief,
  ] = await Promise.all([
    Tenant.countDocuments(),
    Tenant.countDocuments({ status: 'ACTIVE' }),
    Tenant.countDocuments({ status: { $in: ['INACTIVE', 'SUSPENDED'] } }),
    Subscription.countDocuments({ status: 'ACTIVE' }),
    Subscription.countDocuments({
      $or: [{ status: 'EXPIRED' }, { status: 'ACTIVE', end_date: { $lt: now } }],
    }),
    Plan.countDocuments({ status: 'ACTIVE' }),
    SuperAdmin.countDocuments(),
    User.countDocuments(),
    Tenant.aggregate([
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
      { $limit: 12 },
    ]),
    Tenant.find().sort({ createdAt: -1 }).limit(6),
    Subscription.find().sort({ createdAt: -1 }).limit(6),
    PlatformAuditLog.find().sort({ created_at: -1 }).limit(15),
    AuditLog.find().sort({ created_at: -1 }).limit(15),
    Tenant.find().select('tenant_id business_name -_id').lean(),
    User.find().select('user_id name email tenant_id -_id').lean(),
  ]);

  const tenantMap = new Map(allTenants.map((t) => [t.tenant_id, t.business_name]));
  const userMap = new Map(allUsersBrief.map((u) => [u.user_id, u]));

  const combinedAuditLogs = [
    ...recentTenantAuditLogs.map((l) => {
      const json = l.toJSON();
      const actor = userMap.get(json.user_id);
      return {
        ...json,
        source: 'TENANT_USER',
        tenant_name: tenantMap.get(json.tenant_id) || json.tenant_id,
        actor_name: actor?.name || json.user_id,
        actor_email: actor?.email || '',
        target_type: json.module,
        details: `${tenantMap.get(json.tenant_id) || json.tenant_id} · Record: ${json.record_id}`,
      };
    }),
    ...recentPlatformAuditLogs.map((l) => ({
      ...l.toJSON(),
      source: 'PLATFORM_ADMIN',
      tenant_name: 'Platform',
      actor_name: 'Super Admin',
    })),
  ]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 12);

  return {
    kpis: {
      total_tenants: totalTenants,
      active_tenants: activeTenants,
      inactive_or_suspended_tenants: inactiveOrSuspendedTenants,
      active_subscriptions: activeSubscriptions,
      expired_subscriptions: expiredSubscriptions,
      available_plans: availablePlans,
      total_platform_users: totalPlatformUsers + totalTenantUsers,
      total_super_admins: totalPlatformUsers,
      total_tenant_users: totalTenantUsers,
    },
    monthly_tenant_growth: monthlyGrowth.map((g) => ({
      period: `${g._id.year}-${String(g._id.month).padStart(2, '0')}`,
      count: g.count,
    })),
    recent_tenants: recentTenants.map((t) => t.toJSON()),
    recent_subscriptions: recentSubscriptions.map((s) => s.toJSON()),
    recent_audit_logs: combinedAuditLogs,
  };
};

// ---------------- Tenants ----------------
export const listPlatformTenantsService = async (query = {}) => {
  const filter = {};
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [{ business_name: rx }, { email: rx }, { tenant_id: rx }, { GSTIN: rx }];
  }

  const tenants = await Tenant.find(filter).sort({ createdAt: -1 });
  const enriched = await Promise.all(
    tenants.map(async (t) => {
      const json = t.toJSON();
      const [branchCount, userCount, subscription, ownerUser] = await Promise.all([
        Branch.countDocuments({ tenant_id: json.tenant_id }),
        User.countDocuments({ tenant_id: json.tenant_id }),
        Subscription.findOne({ tenant_id: json.tenant_id }).sort({ end_date: -1 }).lean(),
        User.findOne({
          tenant_id: json.tenant_id,
          'role_assignments_embedded.role_name': 'TENANT_ADMIN',
        })
          .select('name email phone -_id')
          .lean(),
      ]);
      const fallbackOwner = ownerUser || await User.findOne({ tenant_id: json.tenant_id }).sort({ createdAt: 1 }).select('name email phone -_id').lean();
      const plan = subscription
        ? await Plan.findOne({ plan_id: subscription.plan_id }).select('plan_id plan_name price -_id').lean()
        : null;
      return {
        ...json,
        branch_count: branchCount,
        user_count: userCount,
        owner_name: fallbackOwner?.name || '',
        owner_email: fallbackOwner?.email || json.email,
        subscription: subscription ? { subscription_id: subscription.subscription_id, status: subscription.status, start_date: subscription.start_date, end_date: subscription.end_date, plan_id: subscription.plan_id, plan_name: plan?.plan_name || subscription.plan_id, price: plan ? toNumber(plan.price) : null } : null,
      };
    })
  );
  return enriched;
};

export const getPlatformTenantDetailService = async (tenantId) => {
  const tenant = await Tenant.findOne({ tenant_id: tenantId });
  if (!tenant) throw new ApiError(404, 'Tenant not found.');

  const [branches, users, subscriptions, plans] = await Promise.all([
    Branch.find({ tenant_id: tenantId }).sort({ createdAt: -1 }),
    User.find({ tenant_id: tenantId }).sort({ createdAt: -1 }),
    Subscription.find({ tenant_id: tenantId }).sort({ end_date: -1 }),
    Plan.find().select('plan_id plan_name price billing_cycle -_id').lean(),
  ]);

  const planMap = new Map(plans.map((p) => [p.plan_id, p]));
  const owner = users.find((u) =>
    (u.role_assignments_embedded || []).some((r) => r.role_name === 'TENANT_ADMIN')
  ) || users[0] || null;

  return {
    tenant: {
      ...tenant.toJSON(),
      owner_name: owner?.name || '',
      owner_email: owner?.email || tenant.email,
    },
    branches: branches.map((b) => b.toJSON()),
    users: users.map((u) => u.toJSON()), // password_hash stripped by User.toJSON()
    subscriptions: subscriptions.map((s) => {
      const json = s.toJSON();
      const plan = planMap.get(json.plan_id);
      return {
        ...json,
        plan_name: plan?.plan_name || json.plan_id,
        price: plan ? toNumber(plan.price) : null,
        billing_cycle: plan?.billing_cycle || '',
      };
    }),
  };
};

export const createPlatformTenantService = async (payload, actor) => {
  const tenantId = String(payload.tenant_id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!tenantId || tenantId.length < 2) {
    throw new ApiError(400, 'Tenant code must be at least 2 alphanumeric characters.');
  }

  const normalizedEmail = String(payload.email || '').trim().toLowerCase();
  const [existingTenantId, existingTenantEmail, existingUserEmail] = await Promise.all([
    Tenant.findOne({ tenant_id: tenantId }).lean(),
    Tenant.findOne({ email: normalizedEmail }).lean(),
    User.findOne({ tenant_id: tenantId, email: normalizedEmail }).lean(),
  ]);

  if (existingTenantId) {
    throw new ApiError(409, `Tenant code '${tenantId}' already exists.`);
  }
  if (existingTenantEmail) {
    throw new ApiError(409, `A tenant with email '${normalizedEmail}' already exists.`);
  }
  if (existingUserEmail) {
    throw new ApiError(409, `Admin email '${normalizedEmail}' is already registered.`);
  }

  let selectedPlan = null;
  if (payload.plan_id) {
    selectedPlan = await Plan.findOne({ plan_id: payload.plan_id, status: 'ACTIVE' }).lean();
    if (!selectedPlan) {
      throw new ApiError(404, `Active SaaS plan '${payload.plan_id}' not found.`);
    }
  }

  const city = String(payload.city || '').trim();
  const state = String(payload.state || '').trim();
  const composedAddress = [city, state].filter(Boolean).join(', ') || 'Head Office';
  const branchCodeRaw = String(payload.branch_code || 'HQ').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const branchId = branchCodeRaw ? `BRN_${tenantId.toUpperCase()}_${branchCodeRaw}` : generateId('BRN');
  const gstin = String(payload.GSTIN || '').trim().toUpperCase();
  const pan = String(payload.PAN || '').trim().toUpperCase();
  const phone = String(payload.phone || '').trim();

  const tenant = await Tenant.create({
    tenant_id: tenantId,
    business_name: payload.business_name.trim(),
    phone,
    email: normalizedEmail,
    GSTIN: gstin,
    PAN: pan,
    status: 'ACTIVE',
  });

  const branch = await Branch.create({
    branch_id: branchId,
    tenant_id: tenantId,
    branch_name: String(payload.branch_name || 'Head Office').trim(),
    address: composedAddress,
    GSTIN: gstin,
    is_active: true,
  });

  const passwordHash = await bcrypt.hash(payload.password, 12);
  const passwordEnc = encryptCredential(payload.password);
  const adminUser = await User.create({
    user_id: generateId('USR'),
    tenant_id: tenantId,
    name: payload.owner_name.trim(),
    email: normalizedEmail,
    phone,
    address: composedAddress,
    password_hash: passwordHash,
    password_enc: passwordEnc,
    status: 'ACTIVE',
    role_assignments_embedded: [
      {
        role_id: 'ROLE_TENANT_ADMIN',
        role_name: 'TENANT_ADMIN',
        branch_id: null,
        branch_scope: 'ALL',
        assigned_permissions: [],
      },
    ],
  });

  let subscription = null;
  if (selectedPlan) {
    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setMonth(
      endDate.getMonth() +
        (selectedPlan.billing_cycle === 'YEARLY' ? 12 : selectedPlan.billing_cycle === 'QUARTERLY' ? 3 : 1)
    );
    const createdSub = await Subscription.create({
      subscription_id: generateId('SUB'),
      tenant_id: tenantId,
      plan_id: selectedPlan.plan_id,
      start_date: startDate,
      end_date: endDate,
      status: 'ACTIVE',
      payment_status: payload.payment_status ? String(payload.payment_status).toUpperCase() : 'PAID',
    });
    subscription = createdSub.toJSON();
  }

  await logPlatformAudit({
    actor,
    action: 'CREATE_TENANT',
    targetType: 'TENANT',
    targetId: tenantId,
    details: `Onboarded ${tenant.business_name} (Owner: ${adminUser.name}, Branch: ${branch.branch_name}${selectedPlan ? `, Plan: ${selectedPlan.plan_name}` : ''})`,
  });

  return {
    tenant: tenant.toJSON(),
    branch: branch.toJSON(),
    admin_user: adminUser.toJSON(),
    subscription,
  };
};

export const updateTenantStatusService = async (tenantId, status, actor) => {
  const tenant = await Tenant.findOne({ tenant_id: tenantId });
  if (!tenant) throw new ApiError(404, 'Tenant not found.');

  const prev = tenant.status;
  tenant.status = status;
  await tenant.save();

  await logPlatformAudit({
    actor,
    action: 'TENANT_STATUS_UPDATE',
    targetType: 'TENANT',
    targetId: tenantId,
    details: `${prev} -> ${status}`,
  });

  return tenant.toJSON();
};

// ---------------- Platform Users (Super Admins & All Tenant Users) ----------------
export const listPlatformUsersService = async () => {
  const users = await SuperAdmin.find().sort({ createdAt: -1 });
  return users.map((u) => u.toJSON());
};

export const listAllTenantUsersService = async (query = {}) => {
  const filter = {};
  if (query.tenant_id) filter.tenant_id = String(query.tenant_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.search) {
    const rx = new RegExp(escapeRegex(String(query.search).trim()), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }, { user_id: rx }, { tenant_id: rx }];
  }

  const [users, tenants, branches] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }),
    Tenant.find().select('tenant_id business_name status -_id').lean(),
    Branch.find().select('branch_id branch_name -_id').lean(),
  ]);

  const tenantMap = new Map(tenants.map((t) => [t.tenant_id, t]));
  const branchMap = new Map(branches.map((b) => [b.branch_id, b.branch_name]));

  return users.map((u) => {
    const json = u.toJSON(); // password_hash stripped automatically
    const tenant = tenantMap.get(json.tenant_id);
    return {
      ...json,
      tenant_name: tenant?.business_name || json.tenant_id,
      tenant_status: tenant?.status || 'UNKNOWN',
      role_assignments_embedded: (json.role_assignments_embedded || []).map((ra) => ({
        ...ra,
        branch_name: ra.branch_scope === 'ALL' ? 'All Branches' : (branchMap.get(ra.branch_id) || ra.branch_id || '—'),
      })),
    };
  });
};

export const updateTenantUserStatusService = async (userId, status, actor) => {
  const user = await User.findOne({ user_id: userId });
  if (!user) throw new ApiError(404, 'Tenant user not found.');
  const prev = user.status;
  user.status = status;
  await user.save();

  await logPlatformAudit({
    actor,
    action: 'TENANT_USER_STATUS_UPDATE',
    targetType: 'USER',
    targetId: userId,
    details: `${user.email} (${user.tenant_id}): ${prev} -> ${status}`,
  });

  return user.toJSON();
};

export const resetTenantUserPasswordService = async (userId, password, actor) => {
  const user = await User.findOne({ user_id: userId });
  if (!user) throw new ApiError(404, 'Tenant user not found.');
  user.password_hash = await bcrypt.hash(password, 12);
  user.password_enc = encryptCredential(password);
  await user.save();

  await logPlatformAudit({
    actor,
    action: 'TENANT_USER_PASSWORD_RESET',
    targetType: 'USER',
    targetId: userId,
    details: `Password reset for ${user.email} (${user.tenant_id})`,
  });

  return { user_id: user.user_id, email: user.email, updated: true };
};

export const revealTenantUserPasswordService = async (userId, actor) => {
  const user = await User.findOne({ user_id: userId }).select('+password_enc');
  if (!user) throw new ApiError(404, 'Tenant user not found.');

  await logPlatformAudit({
    actor,
    action: 'TENANT_USER_PASSWORD_REVEAL',
    targetType: 'USER',
    targetId: userId,
    details: `Credential reveal checked for ${user.email} (${user.tenant_id})`,
  });

  if (!user.password_enc) {
    return {
      user_id: user.user_id,
      email: user.email,
      has_recoverable_password: false,
      password: null,
    };
  }

  let decrypted;
  try {
    decrypted = decryptCredential(user.password_enc);
  } catch {
    return {
      user_id: user.user_id,
      email: user.email,
      has_recoverable_password: false,
      password: null,
      message: 'Encrypted with a different key. Set a new password below to re-sync.',
    };
  }

  return {
    user_id: user.user_id,
    email: user.email,
    has_recoverable_password: true,
    password: decrypted,
  };
};

export const createPlatformUserService = async (payload, actor) => {
  const email = String(payload.email).trim().toLowerCase();
  const exists = await SuperAdmin.findOne({ email }).lean();
  if (exists) throw new ApiError(409, 'A platform user with this email already exists.');

  const passwordHash = await bcrypt.hash(payload.password, 12);
  const created = await SuperAdmin.create({
    super_admin_id: generateId('SA'),
    name: payload.name.trim(),
    email,
    password_hash: passwordHash,
    status: 'ACTIVE',
  });

  await logPlatformAudit({
    actor,
    action: 'CREATE_PLATFORM_USER',
    targetType: 'SUPER_ADMIN',
    targetId: created.super_admin_id,
    details: `Created platform user ${email}`,
  });

  return created.toJSON();
};

export const updatePlatformUserStatusService = async (superAdminId, status, actor) => {
  if (superAdminId === actor.super_admin_id && status !== 'ACTIVE') {
    throw new ApiError(400, 'You cannot deactivate your own Super Admin account.');
  }
  const user = await SuperAdmin.findOne({ super_admin_id: superAdminId });
  if (!user) throw new ApiError(404, 'Platform user not found.');
  const prev = user.status;
  user.status = status;
  await user.save();

  await logPlatformAudit({
    actor,
    action: 'PLATFORM_USER_STATUS_UPDATE',
    targetType: 'SUPER_ADMIN',
    targetId: superAdminId,
    details: `${prev} -> ${status}`,
  });

  return user.toJSON();
};

// ---------------- SaaS Plans ----------------
export const listPlatformPlansService = async () => {
  const plans = await Plan.find().sort({ price: 1 });
  const result = await Promise.all(
    plans.map(async (p) => {
      const json = p.toJSON();
      const activeSubCount = await Subscription.countDocuments({
        plan_id: json.plan_id,
        status: 'ACTIVE',
      });
      return { ...json, active_subscriptions: activeSubCount };
    })
  );
  return result;
};

export const createPlatformPlanService = async (payload, actor) => {
  const planId = (payload.plan_id || generateId('PLAN')).trim().toUpperCase();
  const existing = await Plan.findOne({ plan_id: planId }).lean();
  if (existing) throw new ApiError(409, `Plan '${planId}' already exists.`);

  const plan = await Plan.create({
    plan_id: planId,
    plan_name: payload.plan_name.trim(),
    branch_limit: Number(payload.branch_limit),
    user_limit: Number(payload.user_limit),
    price: String(payload.price),
    billing_cycle: payload.billing_cycle.toUpperCase(),
    description: String(payload.description || '').trim(),
    features: Array.isArray(payload.features)
      ? payload.features.map((f) => String(f).trim()).filter(Boolean)
      : [],
    status: payload.status || 'ACTIVE',
  });

  await logPlatformAudit({
    actor,
    action: 'CREATE_PLAN',
    targetType: 'PLAN',
    targetId: plan.plan_id,
    details: `Created plan ${plan.plan_name} (branches: ${plan.branch_limit}, users: ${plan.user_limit})`,
  });

  return plan.toJSON();
};

export const updatePlatformPlanService = async (planId, payload, actor) => {
  const plan = await Plan.findOne({ plan_id: planId });
  if (!plan) throw new ApiError(404, 'Plan not found.');

  const activeSubCount = await Subscription.countDocuments({ plan_id: planId, status: 'ACTIVE' });
  if (activeSubCount > 0) {
    if (payload.branch_limit !== undefined && Number(payload.branch_limit) < plan.branch_limit) {
      throw new ApiError(409, 'Cannot reduce branch_limit while active subscriptions exist on this plan.');
    }
    if (payload.user_limit !== undefined && Number(payload.user_limit) < plan.user_limit) {
      throw new ApiError(409, 'Cannot reduce user_limit while active subscriptions exist on this plan.');
    }
  }

  if (payload.plan_name !== undefined) plan.plan_name = payload.plan_name.trim();
  if (payload.branch_limit !== undefined) plan.branch_limit = Number(payload.branch_limit);
  if (payload.user_limit !== undefined) plan.user_limit = Number(payload.user_limit);
  if (payload.price !== undefined) plan.price = String(toNumber(payload.price));
  if (payload.billing_cycle !== undefined) plan.billing_cycle = payload.billing_cycle.toUpperCase();
  if (payload.description !== undefined) plan.description = String(payload.description || '').trim();
  if (payload.features !== undefined) {
    plan.features = Array.isArray(payload.features)
      ? payload.features.map((f) => String(f).trim()).filter(Boolean)
      : [];
  }
  if (payload.status !== undefined) {
    if (payload.status === 'INACTIVE' && activeSubCount > 0) {
      throw new ApiError(409, `Cannot deactivate plan with ${activeSubCount} active subscription(s).`);
    }
    plan.status = payload.status;
  }

  await plan.save();
  await logPlatformAudit({
    actor,
    action: 'UPDATE_PLAN',
    targetType: 'PLAN',
    targetId: planId,
    details: `Updated plan ${plan.plan_name}`,
  });

  return plan.toJSON();
};

export const deletePlatformPlanService = async (planId, actor) => {
  const plan = await Plan.findOne({ plan_id: planId });
  if (!plan) throw new ApiError(404, 'Plan not found.');

  const activeSubs = await Subscription.countDocuments({ plan_id: planId, status: 'ACTIVE' });
  if (activeSubs > 0) {
    throw new ApiError(409, `Cannot delete plan with ${activeSubs} active subscription(s). Deactivate or migrate them first.`);
  }

  await Plan.deleteOne({ plan_id: planId });
  await logPlatformAudit({
    actor,
    action: 'DELETE_PLAN',
    targetType: 'PLAN',
    targetId: planId,
    details: `Deleted plan ${plan.plan_name}`,
  });

  return { plan_id: planId, deleted: true };
};

export const updatePlanStatusService = async (planId, status, actor) => {
  const plan = await Plan.findOne({ plan_id: planId });
  if (!plan) throw new ApiError(404, 'Plan not found.');

  if (status === 'INACTIVE') {
    const activeSubs = await Subscription.countDocuments({ plan_id: planId, status: 'ACTIVE' });
    if (activeSubs > 0) {
      throw new ApiError(409, `Cannot deactivate plan with ${activeSubs} active subscription(s).`);
    }
  }

  const prev = plan.status;
  plan.status = status;
  await plan.save();

  await logPlatformAudit({
    actor,
    action: 'PLAN_STATUS_UPDATE',
    targetType: 'PLAN',
    targetId: planId,
    details: `${prev} -> ${status}`,
  });

  return plan.toJSON();
};

// ---------------- Subscriptions ----------------
export const listPlatformSubscriptionsService = async (query = {}) => {
  const filter = {};
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.tenant_id) filter.tenant_id = String(query.tenant_id).trim();

  const subs = await Subscription.find(filter).sort({ createdAt: -1 });
  const enriched = await Promise.all(
    subs.map(async (s) => {
      const json = s.toJSON();
      const [tenant, plan] = await Promise.all([
        Tenant.findOne({ tenant_id: json.tenant_id }).select('business_name email -_id').lean(),
        Plan.findOne({ plan_id: json.plan_id }).select('plan_name branch_limit user_limit price billing_cycle -_id').lean(),
      ]);
      return {
        ...json,
        tenant_name: tenant?.business_name || json.tenant_id,
        plan_name: plan?.plan_name || json.plan_id,
        branch_limit: plan?.branch_limit ?? null,
        user_limit: plan?.user_limit ?? null,
        price: plan ? toNumber(plan.price) : null,
      };
    })
  );
  return enriched;
};

export const createPlatformSubscriptionService = async (payload, actor) => {
  const tenant = await Tenant.findOne({ tenant_id: payload.tenant_id }).lean();
  if (!tenant) throw new ApiError(404, 'Tenant not found.');
  const plan = await Plan.findOne({ plan_id: payload.plan_id, status: 'ACTIVE' }).lean();
  if (!plan) throw new ApiError(404, 'Active plan not found.');

  const startDate = payload.start_date ? new Date(payload.start_date) : new Date();
  const endDate = payload.end_date
    ? new Date(payload.end_date)
    : new Date(new Date(startDate).setMonth(startDate.getMonth() + (plan.billing_cycle === 'YEARLY' ? 12 : plan.billing_cycle === 'QUARTERLY' ? 3 : 1)));

  const sub = await Subscription.create({
    subscription_id: generateId('SUB'),
    tenant_id: tenant.tenant_id,
    plan_id: plan.plan_id,
    start_date: startDate,
    end_date: endDate,
    status: payload.status || 'ACTIVE',
    payment_status: payload.payment_status ? String(payload.payment_status).toUpperCase() : 'PAID',
  });

  await logPlatformAudit({
    actor,
    action: 'CREATE_SUBSCRIPTION',
    targetType: 'SUBSCRIPTION',
    targetId: sub.subscription_id,
    details: `Assigned ${plan.plan_name} to ${tenant.business_name} (${sub.status}, payment: ${sub.payment_status})`,
  });

  return sub.toJSON();
};

export const upgradeSubscriptionService = async (subscriptionId, payload, actor) => {
  const sub = await Subscription.findOne({ subscription_id: subscriptionId });
  if (!sub) throw new ApiError(404, 'Subscription not found.');

  const newPlan = await Plan.findOne({ plan_id: payload.plan_id, status: 'ACTIVE' }).lean();
  if (!newPlan) throw new ApiError(404, 'Active target SaaS plan not found.');

  const prevPlanId = sub.plan_id;
  sub.plan_id = newPlan.plan_id;
  sub.status = 'ACTIVE';
  if (payload.payment_status) {
    sub.payment_status = String(payload.payment_status).toUpperCase();
  }
  const base = sub.end_date && new Date(sub.end_date) > new Date() ? new Date(sub.end_date) : new Date();
  base.setMonth(
    base.getMonth() + (newPlan.billing_cycle === 'YEARLY' ? 12 : newPlan.billing_cycle === 'QUARTERLY' ? 3 : 1)
  );
  sub.end_date = base;
  await sub.save();

  await logPlatformAudit({
    actor,
    action: 'UPGRADE_SUBSCRIPTION',
    targetType: 'SUBSCRIPTION',
    targetId: subscriptionId,
    details: `${prevPlanId} -> ${newPlan.plan_id} (payment: ${sub.payment_status})`,
  });

  return sub.toJSON();
};

export const updateSubscriptionPaymentStatusService = async (subscriptionId, paymentStatus, actor) => {
  const sub = await Subscription.findOne({ subscription_id: subscriptionId });
  if (!sub) throw new ApiError(404, 'Subscription not found.');

  const prev = sub.payment_status || 'PENDING';
  sub.payment_status = String(paymentStatus).toUpperCase();
  await sub.save();

  await logPlatformAudit({
    actor,
    action: 'SUBSCRIPTION_PAYMENT_UPDATE',
    targetType: 'SUBSCRIPTION',
    targetId: subscriptionId,
    details: `Payment: ${prev} -> ${sub.payment_status}`,
  });

  return sub.toJSON();
};

export const renewSubscriptionService = async (subscriptionId, months, actor) => {
  const sub = await Subscription.findOne({ subscription_id: subscriptionId });
  if (!sub) throw new ApiError(404, 'Subscription not found.');

  const base = sub.end_date && new Date(sub.end_date) > new Date() ? new Date(sub.end_date) : new Date();
  base.setMonth(base.getMonth() + Number(months || 1));
  sub.end_date = base;
  sub.status = 'ACTIVE';
  await sub.save();

  await logPlatformAudit({
    actor,
    action: 'RENEW_SUBSCRIPTION',
    targetType: 'SUBSCRIPTION',
    targetId: subscriptionId,
    details: `Extended by ${months} month(s) to ${base.toISOString().slice(0, 10)}`,
  });

  return sub.toJSON();
};

export const updateSubscriptionStatusService = async (subscriptionId, status, actor, paymentStatus = undefined) => {
  const sub = await Subscription.findOne({ subscription_id: subscriptionId });
  if (!sub) throw new ApiError(404, 'Subscription not found.');
  const prev = sub.status;
  sub.status = status;
  if (paymentStatus) {
    sub.payment_status = String(paymentStatus).toUpperCase();
  }
  await sub.save();

  await logPlatformAudit({
    actor,
    action: 'SUBSCRIPTION_STATUS_UPDATE',
    targetType: 'SUBSCRIPTION',
    targetId: subscriptionId,
    details: `${prev} -> ${status}${paymentStatus ? ` (payment: ${sub.payment_status})` : ''}`,
  });

  return sub.toJSON();
};

// ---------------- Platform Audit Logs (Synced: Super Admins + All Tenant Users) ----------------
export const listPlatformAuditLogsService = async (query = {}) => {
  const pFilter = {};
  const tFilter = {};
  if (query.action) {
    const act = String(query.action).toUpperCase();
    pFilter.action = act;
    tFilter.action = act;
  }
  if (query.target_type) {
    const tgt = String(query.target_type).toUpperCase();
    pFilter.target_type = tgt;
    tFilter.module = tgt;
  }

  const [platformLogs, tenantLogs, allTenants, allUsersBrief] = await Promise.all([
    PlatformAuditLog.find(pFilter).sort({ created_at: -1 }).limit(150),
    AuditLog.find(tFilter).sort({ created_at: -1 }).limit(150),
    Tenant.find().select('tenant_id business_name -_id').lean(),
    User.find().select('user_id name email tenant_id -_id').lean(),
  ]);

  const tenantMap = new Map(allTenants.map((t) => [t.tenant_id, t.business_name]));
  const userMap = new Map(allUsersBrief.map((u) => [u.user_id, u]));

  return [
    ...tenantLogs.map((l) => {
      const json = l.toJSON();
      const actor = userMap.get(json.user_id);
      return {
        ...json,
        source: 'TENANT_USER',
        tenant_name: tenantMap.get(json.tenant_id) || json.tenant_id,
        actor_name: actor?.name || json.user_id,
        actor_email: actor?.email || '',
        target_type: json.module,
        target_id: json.record_id,
        details: `${tenantMap.get(json.tenant_id) || json.tenant_id} · Record: ${json.record_id}`,
      };
    }),
    ...platformLogs.map((l) => ({
      ...l.toJSON(),
      source: 'PLATFORM_ADMIN',
      tenant_name: 'Platform',
      actor_name: 'Super Admin',
    })),
  ]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 200);
};
