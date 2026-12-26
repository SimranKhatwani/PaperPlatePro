import { ROLES } from './roles.js';
import { PERMISSIONS, ALL_PERMISSIONS, VALID_PERMISSION_SET } from './permissions.js';

export const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.TENANT_ADMIN]: [...ALL_PERMISSIONS],

  [ROLES.BRANCH_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.SUPPLIERS_READ,
    PERMISSIONS.PURCHASE_ORDERS_READ,
    PERMISSIONS.PURCHASE_ORDERS_APPROVE,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.PRODUCTION_READ,
    PERMISSIONS.PRODUCTION_UPDATE,
    PERMISSIONS.QC_APPROVE,
    PERMISSIONS.SALES_ORDERS_READ,
    PERMISSIONS.DISPATCH_READ,
    PERMISSIONS.INVOICES_READ,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.RETURNS_READ,
    PERMISSIONS.REPORTS_VIEW,
    PERMISSIONS.USERS_READ,
  ],

  [ROLES.PURCHASE_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.SUPPLIERS_CREATE,
    PERMISSIONS.SUPPLIERS_READ,
    PERMISSIONS.SUPPLIERS_UPDATE,
    PERMISSIONS.SUPPLIERS_DELETE,
    PERMISSIONS.PURCHASE_ORDERS_CREATE,
    PERMISSIONS.PURCHASE_ORDERS_READ,
    PERMISSIONS.PURCHASE_ORDERS_UPDATE,
    PERMISSIONS.PURCHASE_ORDERS_APPROVE,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.REPORTS_VIEW,
  ],

  [ROLES.INVENTORY_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.INVENTORY_ADJUST,
    PERMISSIONS.PURCHASE_ORDERS_READ,
    PERMISSIONS.PRODUCTION_READ,
    PERMISSIONS.REPORTS_VIEW,
  ],

  [ROLES.PRODUCTION_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.PRODUCTION_CREATE,
    PERMISSIONS.PRODUCTION_READ,
    PERMISSIONS.PRODUCTION_UPDATE,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.SALES_ORDERS_READ,
    PERMISSIONS.REPORTS_VIEW,
  ],

  [ROLES.QC_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.QC_INSPECT,
    PERMISSIONS.QC_APPROVE,
    PERMISSIONS.PRODUCTION_READ,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.REPORTS_VIEW,
  ],

  [ROLES.SALES_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.CUSTOMERS_CREATE,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.CUSTOMERS_UPDATE,
    PERMISSIONS.CUSTOMERS_DELETE,
    PERMISSIONS.SALES_ORDERS_CREATE,
    PERMISSIONS.SALES_ORDERS_READ,
    PERMISSIONS.SALES_ORDERS_UPDATE,
    PERMISSIONS.INVOICES_CREATE,
    PERMISSIONS.INVOICES_READ,
    PERMISSIONS.RETURNS_CREATE,
    PERMISSIONS.RETURNS_READ,
    PERMISSIONS.REPORTS_VIEW,
  ],

  [ROLES.ACCOUNTANT]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.SUPPLIERS_READ,
    PERMISSIONS.INVOICES_CREATE,
    PERMISSIONS.INVOICES_READ,
    PERMISSIONS.PAYMENTS_CREATE,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.RETURNS_READ,
    PERMISSIONS.FINANCIAL_ADJUSTMENTS_CREATE,
    PERMISSIONS.FINANCIAL_ADJUSTMENTS_READ,
    PERMISSIONS.REPORTS_VIEW,
  ],

  [ROLES.DISPATCH_MANAGER]: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.SALES_ORDERS_READ,
    PERMISSIONS.INVOICES_READ,
    PERMISSIONS.DISPATCH_CREATE,
    PERMISSIONS.DISPATCH_READ,
    PERMISSIONS.DISPATCH_UPDATE,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.REPORTS_VIEW,
  ],

  // STAFF receives no default permissions; only explicitly assigned permissions apply.
  [ROLES.STAFF]: [],
});

export const isTenantAdmin = (roleAssignments = []) => {
  return roleAssignments.some(
    (assignment) => assignment.role_name === ROLES.TENANT_ADMIN
  );
};

export const getEffectivePermissions = (roleAssignments = [], branchId = null) => {
  const permissionSet = new Set();

  for (const assignment of roleAssignments) {
    if (
      branchId &&
      assignment.branch_scope !== 'ALL' &&
      assignment.branch_id !== branchId
    ) {
      continue;
    }

    const basePermissions = ROLE_PERMISSIONS[assignment.role_name] || [];
    for (const perm of basePermissions) {
      permissionSet.add(perm);
    }

    if (Array.isArray(assignment.assigned_permissions)) {
      for (const perm of assignment.assigned_permissions) {
        if (VALID_PERMISSION_SET.has(perm)) {
          permissionSet.add(perm);
        }
      }
    }
  }

  return Array.from(permissionSet).sort();
};

export const getAccessibleBranchScope = (roleAssignments = []) => {
  const hasAllBranchAccess = roleAssignments.some(
    (assignment) =>
      assignment.role_name === ROLES.TENANT_ADMIN ||
      assignment.branch_scope === 'ALL'
  );

  if (hasAllBranchAccess) {
    return { allBranches: true, branchIds: [] };
  }

  const branchIds = Array.from(
    new Set(
      roleAssignments
        .map((assignment) => assignment.branch_id)
        .filter((id) => typeof id === 'string' && id.trim().length > 0)
    )
  );

  return { allBranches: false, branchIds };
};

export const canAccessBranch = (roleAssignments = [], targetBranchId) => {
  if (!targetBranchId) return false;
  const scope = getAccessibleBranchScope(roleAssignments);
  if (scope.allBranches) return true;
  return scope.branchIds.includes(targetBranchId);
};
