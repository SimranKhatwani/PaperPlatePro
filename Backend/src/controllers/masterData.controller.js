/**
 * @file Master data controllers
 * Handles customers, suppliers, raw materials, finished goods, and embedded BOM components.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as master from '../services/masterData.service.js';

// Customers
export const createCustomer = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Customer created.', await master.createCustomerService(req.tenantId, req.body, req.auth.user_id))
);
export const listCustomers = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Customers fetched.', await master.listCustomersService(req.tenantId, req.query))
);
export const getCustomerById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Customer fetched.', await master.getCustomerByIdService(req.tenantId, req.params.id))
);
export const getCustomerHistory = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Customer history fetched.', await master.getCustomerLedgerHistoryService(req.tenantId, req.params.id))
);
export const updateCustomer = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Customer updated.', await master.updateCustomerService(req.tenantId, req.params.id, req.body, req.auth.user_id))
);
export const updateCustomerStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Customer status updated.', await master.updateCustomerStatusService(req.tenantId, req.params.id, req.body.status, req.auth.user_id))
);
export const deleteCustomer = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Customer deleted.', await master.deleteCustomerService(req.tenantId, req.params.id, req.auth.user_id))
);

// Suppliers
export const createSupplier = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Supplier created.', await master.createSupplierService(req.tenantId, req.body, req.auth.user_id))
);
export const listSuppliers = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Suppliers fetched.', await master.listSuppliersService(req.tenantId, req.query))
);
export const getSupplierById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Supplier fetched.', await master.getSupplierByIdService(req.tenantId, req.params.id))
);
export const getSupplierHistory = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Supplier history fetched.', await master.getSupplierLedgerHistoryService(req.tenantId, req.params.id))
);
export const updateSupplier = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Supplier updated.', await master.updateSupplierService(req.tenantId, req.params.id, req.body, req.auth.user_id))
);
export const updateSupplierStatus = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Supplier status updated.', await master.updateSupplierStatusService(req.tenantId, req.params.id, req.body.status, req.auth.user_id))
);
export const deleteSupplier = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Supplier deleted.', await master.deleteSupplierService(req.tenantId, req.params.id, req.auth.user_id))
);

// Raw Materials
export const createRawMaterial = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Raw material created.', await master.createRawMaterialService(req.tenantId, req.body, req.auth.user_id))
);
export const listRawMaterials = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Raw materials fetched.', await master.listRawMaterialsService(req.tenantId, req.query))
);
export const getRawMaterialById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Raw material fetched.', await master.getRawMaterialByIdService(req.tenantId, req.params.id, req.query.branch_id || null))
);
export const updateRawMaterial = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Raw material updated.', await master.updateRawMaterialService(req.tenantId, req.params.id, req.body, req.auth.user_id))
);
export const deleteRawMaterial = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Raw material deleted.', await master.deleteRawMaterialService(req.tenantId, req.params.id, req.auth.user_id))
);

// Finished Goods & BOM
export const createFinishedGood = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Finished good created.', await master.createFinishedGoodService(req.tenantId, req.body, req.auth.user_id))
);
export const listFinishedGoods = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Finished goods fetched.', await master.listFinishedGoodsService(req.tenantId, req.query))
);
export const getFinishedGoodById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Finished good fetched.', await master.getFinishedGoodByIdService(req.tenantId, req.params.id, req.query.branch_id || null))
);
export const updateFinishedGood = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Finished good updated.', await master.updateFinishedGoodService(req.tenantId, req.params.id, req.body, req.auth.user_id))
);
export const deleteFinishedGood = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Finished good deleted.', await master.deleteFinishedGoodService(req.tenantId, req.params.id, req.auth.user_id))
);
export const upsertBomComponent = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'BOM component saved.', await master.upsertBomComponentService(req.tenantId, req.params.id, req.body, req.auth.user_id))
);
export const removeBomComponent = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'BOM component removed.', await master.removeBomComponentService(req.tenantId, req.params.id, req.params.materialId, req.auth.user_id))
);
