/**
 * @file Idempotent seed script for base subscription plans and optional dev-only demo tenant/admin.
 * Never seeds default passwords in production and creates zero role/permission collections.
 */
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'url';
import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Plan } from '../models/Plan.model.js';
import { Subscription } from '../models/Subscription.model.js';
import { Tenant } from '../models/Tenant.model.js';
import { Branch } from '../models/Branch.model.js';
import { User } from '../models/User.model.js';
import { ROLES, ROLE_DEFINITIONS } from './roles.js';
import { ROLE_PERMISSIONS } from './rolePermissions.js';
import { ALL_PERMISSIONS } from './permissions.js';
import { generateId } from '../utils/generateId.js';

export const getRbacConfig = () => ({
  roles: Object.values(ROLE_DEFINITIONS),
  permissions: ALL_PERMISSIONS,
  rolePermissions: ROLE_PERMISSIONS,
});

const DEFAULT_PLANS = [
  {
    plan_id: 'PLAN_STARTER',
    plan_name: 'Starter',
    branch_limit: 1,
    user_limit: 10,
    price: '999.00',
    billing_cycle: 'MONTHLY',
    status: 'ACTIVE',
  },
  {
    plan_id: 'PLAN_GROWTH',
    plan_name: 'Growth',
    branch_limit: 3,
    user_limit: 30,
    price: '2499.00',
    billing_cycle: 'MONTHLY',
    status: 'ACTIVE',
  },
  {
    plan_id: 'PLAN_ENTERPRISE',
    plan_name: 'Enterprise',
    branch_limit: 10,
    user_limit: 100,
    price: '5999.00',
    billing_cycle: 'MONTHLY',
    status: 'ACTIVE',
  },
];

export const seedPlans = async () => {
  for (const planData of DEFAULT_PLANS) {
    await Plan.updateOne(
      { plan_id: planData.plan_id },
      { $setOnInsert: planData },
      { upsert: true }
    );
  }
  console.log(`[SEED] Verified ${DEFAULT_PLANS.length} base subscription plans.`);
};

export const seedDemoTenant = async () => {
  if (env.isProduction) {
    console.warn('[SEED] Demo data seeding is strictly disabled in production.');
    return null;
  }

  if (env.SEED_DEMO_DATA !== 'true') {
    console.log(
      '[SEED] Skipping demo tenant/user creation (set SEED_DEMO_DATA=true in development to enable).'
    );
    return null;
  }

  const adminPassword = env.SEED_ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 8) {
    throw new Error(
      'SEED_ADMIN_PASSWORD (min 8 characters) must be set in .env when SEED_DEMO_DATA=true.'
    );
  }

  const tenantEmail = (env.SEED_TENANT_EMAIL || 'admin@demo-paper.local').toLowerCase();
  const tenantName = env.SEED_TENANT_NAME || 'Demo Paper Products Pvt Ltd';
  const tenantPhone = env.SEED_TENANT_PHONE || '9876543210';
  const branchName = env.SEED_BRANCH_NAME || 'Main Manufacturing Unit';
  const branchAddress = env.SEED_BRANCH_ADDRESS || 'Plot 12, Industrial Estate';
  const adminName = env.SEED_ADMIN_NAME || 'Tenant Administrator';
  const adminEmail = (env.SEED_ADMIN_EMAIL || tenantEmail).toLowerCase();

  let tenant = await Tenant.findOne({ email: tenantEmail });
  if (!tenant) {
    tenant = await Tenant.create({
      tenant_id: generateId('TNT'),
      business_name: tenantName,
      phone: tenantPhone,
      email: tenantEmail,
      GSTIN: env.SEED_TENANT_GSTIN || '',
      PAN: env.SEED_TENANT_PAN || '',
      status: 'ACTIVE',
    });
    console.log(`[SEED] Created demo tenant: ${tenant.tenant_id}`);
  } else {
    console.log(`[SEED] Demo tenant already exists: ${tenant.tenant_id}`);
  }

  let subscription = await Subscription.findOne({
    tenant_id: tenant.tenant_id,
    status: 'ACTIVE',
  });
  if (!subscription) {
    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setFullYear(endDate.getFullYear() + 1);

    subscription = await Subscription.create({
      subscription_id: generateId('SUB'),
      tenant_id: tenant.tenant_id,
      plan_id: 'PLAN_GROWTH',
      start_date: startDate,
      end_date: endDate,
      status: 'ACTIVE',
    });
    console.log(`[SEED] Created demo subscription: ${subscription.subscription_id}`);
  } else {
    console.log(`[SEED] Demo subscription already exists: ${subscription.subscription_id}`);
  }

  let branch = await Branch.findOne({
    tenant_id: tenant.tenant_id,
    branch_name: branchName,
  });
  if (!branch) {
    branch = await Branch.create({
      branch_id: generateId('BRN'),
      tenant_id: tenant.tenant_id,
      branch_name: branchName,
      address: branchAddress,
      GSTIN: env.SEED_TENANT_GSTIN || '',
      is_active: true,
    });
    console.log(`[SEED] Created demo branch: ${branch.branch_id}`);
  } else {
    console.log(`[SEED] Demo branch already exists: ${branch.branch_id}`);
  }

  let adminUser = await User.findOne({
    tenant_id: tenant.tenant_id,
    email: adminEmail,
  });
  if (!adminUser) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    adminUser = await User.create({
      user_id: generateId('USR'),
      tenant_id: tenant.tenant_id,
      name: adminName,
      email: adminEmail,
      password_hash: passwordHash,
      status: 'ACTIVE',
      role_assignments_embedded: [
        {
          role_id: ROLE_DEFINITIONS[ROLES.TENANT_ADMIN].role_id,
          role_name: ROLES.TENANT_ADMIN,
          branch_id: null,
          branch_scope: 'ALL',
          assigned_permissions: [],
        },
      ],
    });
    console.log(`[SEED] Created demo TENANT_ADMIN user: ${adminUser.user_id}`);
  } else {
    console.log(`[SEED] Demo TENANT_ADMIN user already exists: ${adminUser.user_id}`);
  }

  return { tenant, subscription, branch, adminUser };
};

export const runSeed = async () => {
  await connectDatabase();
  const rbac = getRbacConfig();
  console.log(
    `[SEED] Loaded ${rbac.roles.length} system roles and ${rbac.permissions.length} permissions in code (no role/permission collections created).`
  );
  await seedPlans();
  await seedDemoTenant();
};

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runSeed()
    .then(async () => {
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (error) => {
      console.error('[SEED] Failed:', error.message);
      await disconnectDatabase();
      process.exit(1);
    });
}
