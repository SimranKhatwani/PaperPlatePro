/**
 * @file System role definitions (code-only RBAC — no ROLE collection in MongoDB).
 */
export const ROLES = Object.freeze({
  TENANT_ADMIN: 'TENANT_ADMIN',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  PURCHASE_MANAGER: 'PURCHASE_MANAGER',
  INVENTORY_MANAGER: 'INVENTORY_MANAGER',
  PRODUCTION_MANAGER: 'PRODUCTION_MANAGER',
  QC_MANAGER: 'QC_MANAGER',
  SALES_MANAGER: 'SALES_MANAGER',
  ACCOUNTANT: 'ACCOUNTANT',
  DISPATCH_MANAGER: 'DISPATCH_MANAGER',
  STAFF: 'STAFF',
});

export const SYSTEM_ROLE_NAMES = Object.freeze(Object.values(ROLES));

export const ROLE_DEFINITIONS = Object.freeze({
  [ROLES.TENANT_ADMIN]: {
    role_id: 'ROLE_TENANT_ADMIN',
    role_name: ROLES.TENANT_ADMIN,
    description: 'Full access to all modules and branches within the tenant',
    default_branch_scope: 'ALL',
  },
  [ROLES.BRANCH_MANAGER]: {
    role_id: 'ROLE_BRANCH_MANAGER',
    role_name: ROLES.BRANCH_MANAGER,
    description: 'Operational management limited to assigned branches',
    default_branch_scope: 'ASSIGNED',
  },
  [ROLES.PURCHASE_MANAGER]: {
    role_id: 'ROLE_PURCHASE_MANAGER',
    role_name: ROLES.PURCHASE_MANAGER,
    description: 'Manages suppliers and purchase orders',
    default_branch_scope: 'ASSIGNED',
  },
  [ROLES.INVENTORY_MANAGER]: {
    role_id: 'ROLE_INVENTORY_MANAGER',
    role_name: ROLES.INVENTORY_MANAGER,
    description: 'Manages raw materials, rolls, stock locations, and inventory',
    default_branch_scope: 'ASSIGNED',
  },
  [ROLES.PRODUCTION_MANAGER]: {
    role_id: 'ROLE_PRODUCTION_MANAGER',
    role_name: ROLES.PRODUCTION_MANAGER,
    description: 'Manages work orders, material issues, and production entries',
    default_branch_scope: 'ASSIGNED',
  },
  [ROLES.QC_MANAGER]: {
    role_id: 'ROLE_QC_MANAGER',
    role_name: ROLES.QC_MANAGER,
    description: 'Performs and approves quality control inspections',
    default_branch_scope: 'ASSIGNED',
  },
  [ROLES.SALES_MANAGER]: {
    role_id: 'ROLE_SALES_MANAGER',
    role_name: ROLES.SALES_MANAGER,
    description: 'Manages customers, sales orders, invoices, and returns',
    default_branch_scope: 'ASSIGNED',
  },
  [ROLES.ACCOUNTANT]: {
    role_id: 'ROLE_ACCOUNTANT',
    role_name: ROLES.ACCOUNTANT,
    description: 'Manages invoices, payments, financial adjustments, and reports',
    default_branch_scope: 'ASSIGNED',
  },
  [ROLES.DISPATCH_MANAGER]: {
    role_id: 'ROLE_DISPATCH_MANAGER',
    role_name: ROLES.DISPATCH_MANAGER,
    description: 'Manages vehicle dispatch and delivery registers',
    default_branch_scope: 'ASSIGNED',
  },
  [ROLES.STAFF]: {
    role_id: 'ROLE_STAFF',
    role_name: ROLES.STAFF,
    description: 'Limited access governed strictly by explicitly assigned permissions',
    default_branch_scope: 'ASSIGNED',
  },
});

export const getRoleIdByName = (roleName) => {
  const def = ROLE_DEFINITIONS[roleName];
  return def ? def.role_id : null;
};
