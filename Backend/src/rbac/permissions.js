/**
 * @file Centralized module:action permission constants (code-only RBAC — no PERMISSION collection).
 */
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

  RAW_MATERIALS_CREATE: 'raw_materials:create',
  RAW_MATERIALS_READ: 'raw_materials:read',
  RAW_MATERIALS_UPDATE: 'raw_materials:update',
  RAW_MATERIALS_DELETE: 'raw_materials:delete',

  FINISHED_GOODS_CREATE: 'finished_goods:create',
  FINISHED_GOODS_READ: 'finished_goods:read',
  FINISHED_GOODS_UPDATE: 'finished_goods:update',
  FINISHED_GOODS_DELETE: 'finished_goods:delete',

  PURCHASE_ORDERS_CREATE: 'purchase_orders:create',
  PURCHASE_ORDERS_READ: 'purchase_orders:read',
  PURCHASE_ORDERS_UPDATE: 'purchase_orders:update',
  PURCHASE_ORDERS_APPROVE: 'purchase_orders:approve',
  PURCHASE_ORDERS_CANCEL: 'purchase_orders:cancel',

  GRN_CREATE: 'grn:create',
  GRN_READ: 'grn:read',
  GRN_UPDATE: 'grn:update',
  GRN_CANCEL: 'grn:cancel',

  INVENTORY_VIEW: 'inventory:view',
  INVENTORY_TRANSFER: 'inventory:transfer',
  INVENTORY_ADJUST: 'inventory:adjust',
  INVENTORY_LOCATIONS_MANAGE: 'inventory:locations_manage',
  ROLL_TRACEABILITY_VIEW: 'roll_traceability:view',

  WORK_ORDERS_CREATE: 'work_orders:create',
  WORK_ORDERS_READ: 'work_orders:read',
  WORK_ORDERS_UPDATE: 'work_orders:update',
  WORK_ORDERS_CANCEL: 'work_orders:cancel',

  MATERIAL_ISSUES_CREATE: 'material_issues:create',
  MATERIAL_ISSUES_READ: 'material_issues:read',
  MATERIAL_ISSUES_CANCEL: 'material_issues:cancel',

  PRODUCTION_CREATE: 'production:create',
  PRODUCTION_READ: 'production:read',
  PRODUCTION_UPDATE: 'production:update',

  PACKAGING_CREATE: 'packaging:create',
  PACKAGING_READ: 'packaging:read',
  PACKAGING_CANCEL: 'packaging:cancel',

  QC_INSPECT: 'qc:inspect',
  QC_READ: 'qc:read',
  QC_APPROVE: 'qc:approve',

  SALES_ORDERS_CREATE: 'sales_orders:create',
  SALES_ORDERS_READ: 'sales_orders:read',
  SALES_ORDERS_UPDATE: 'sales_orders:update',
  SALES_ORDERS_APPROVE: 'sales_orders:approve',
  SALES_ORDERS_CANCEL: 'sales_orders:cancel',

  DISPATCH_CREATE: 'dispatch:create',
  DISPATCH_READ: 'dispatch:read',
  DISPATCH_UPDATE: 'dispatch:update',
  DISPATCH_CANCEL: 'dispatch:cancel',

  DELIVERY_CREATE: 'delivery:create',
  DELIVERY_READ: 'delivery:read',
  DELIVERY_UPDATE: 'delivery:update',

  INVOICES_CREATE: 'invoices:create',
  INVOICES_READ: 'invoices:read',
  INVOICES_UPDATE: 'invoices:update',
  INVOICES_POST: 'invoices:post',
  INVOICES_CANCEL: 'invoices:cancel',

  PAYMENTS_CREATE: 'payments:create',
  PAYMENTS_READ: 'payments:read',
  PAYMENTS_UPDATE: 'payments:update',
  PAYMENTS_CANCEL: 'payments:cancel',

  RETURNS_CREATE: 'returns:create',
  RETURNS_READ: 'returns:read',
  RETURNS_UPDATE: 'returns:update',
  RETURNS_APPROVE: 'returns:approve',
  RETURNS_CANCEL: 'returns:cancel',

  FINANCIAL_ADJUSTMENTS_CREATE: 'financial_adjustments:create',
  FINANCIAL_ADJUSTMENTS_READ: 'financial_adjustments:read',
  FINANCIAL_ADJUSTMENTS_UPDATE: 'financial_adjustments:update',
  FINANCIAL_ADJUSTMENTS_APPROVE: 'financial_adjustments:approve',
  FINANCIAL_ADJUSTMENTS_CANCEL: 'financial_adjustments:cancel',

  REPORTS_VIEW: 'reports:view',
  AUDIT_LOGS_VIEW: 'audit_logs:view',

  USERS_CREATE: 'users:create',
  USERS_READ: 'users:read',
  USERS_UPDATE: 'users:update',
  USERS_ASSIGN_ROLE: 'users:assign_role',

  BRANCHES_MANAGE: 'branches:manage',
  SETTINGS_MANAGE: 'settings:manage',
});

export const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));
export const VALID_PERMISSION_SET = new Set(ALL_PERMISSIONS);
