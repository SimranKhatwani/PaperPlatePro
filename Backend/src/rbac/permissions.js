export const PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: 'dashboard:view',

  CUSTOMERS_CREATE: 'customers:create',
  CUSTOMERS_READ: 'customers:read',
  CUSTOMERS_UPDATE: 'customers:update',
  CUSTOMERS_DELETE: 'customers:delete',

  SUPPLIERS_CREATE: 'suppliers:create',
  SUPPLIERS_READ: 'suppliers:read',
  SUPPLIERS_UPDATE: 'suppliers:update',
  SUPPLIERS_DELETE: 'suppliers:delete',

  PURCHASE_ORDERS_CREATE: 'purchase_orders:create',
  PURCHASE_ORDERS_READ: 'purchase_orders:read',
  PURCHASE_ORDERS_UPDATE: 'purchase_orders:update',
  PURCHASE_ORDERS_APPROVE: 'purchase_orders:approve',

  INVENTORY_VIEW: 'inventory:view',
  INVENTORY_ADJUST: 'inventory:adjust',

  PRODUCTION_CREATE: 'production:create',
  PRODUCTION_READ: 'production:read',
  PRODUCTION_UPDATE: 'production:update',

  QC_INSPECT: 'qc:inspect',
  QC_APPROVE: 'qc:approve',

  SALES_ORDERS_CREATE: 'sales_orders:create',
  SALES_ORDERS_READ: 'sales_orders:read',
  SALES_ORDERS_UPDATE: 'sales_orders:update',

  DISPATCH_CREATE: 'dispatch:create',
  DISPATCH_READ: 'dispatch:read',
  DISPATCH_UPDATE: 'dispatch:update',

  INVOICES_CREATE: 'invoices:create',
  INVOICES_READ: 'invoices:read',

  PAYMENTS_CREATE: 'payments:create',
  PAYMENTS_READ: 'payments:read',

  RETURNS_CREATE: 'returns:create',
  RETURNS_READ: 'returns:read',

  FINANCIAL_ADJUSTMENTS_CREATE: 'financial_adjustments:create',
  FINANCIAL_ADJUSTMENTS_READ: 'financial_adjustments:read',

  REPORTS_VIEW: 'reports:view',

  USERS_CREATE: 'users:create',
  USERS_READ: 'users:read',
  USERS_UPDATE: 'users:update',
  USERS_ASSIGN_ROLE: 'users:assign_role',

  BRANCHES_MANAGE: 'branches:manage',
  SETTINGS_MANAGE: 'settings:manage',
});

export const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));
export const VALID_PERMISSION_SET = new Set(ALL_PERMISSIONS);
