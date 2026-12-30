/**
 * @file Sales controllers
 * Handles sales orders and GST sales invoices.
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as sales from '../services/sales.service.js';

export const createSalesOrder = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Sales order created.', await sales.createSalesOrderService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listSalesOrders = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales orders fetched.', await sales.listSalesOrdersService(req.tenantId, req.query, req.auth))
);
export const getSalesOrderById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales order fetched.', await sales.getSalesOrderByIdService(req.tenantId, req.params.id, req.auth))
);
export const updateSalesOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales order updated.', await sales.updateSalesOrderService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth))
);
export const confirmSalesOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales order confirmed.', await sales.confirmSalesOrderService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
export const cancelSalesOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales order cancelled.', await sales.cancelSalesOrderService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);

export const createSalesInvoice = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Sales invoice created.', await sales.createSalesInvoiceService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listSalesInvoices = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales invoices fetched.', await sales.listSalesInvoicesService(req.tenantId, req.query, req.auth))
);
export const getSalesInvoiceById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales invoice fetched.', await sales.getSalesInvoiceByIdService(req.tenantId, req.params.id, req.auth))
);
export const postSalesInvoice = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales invoice posted.', await sales.postSalesInvoiceService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
export const cancelSalesInvoice = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Sales invoice cancelled.', await sales.cancelSalesInvoiceService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
