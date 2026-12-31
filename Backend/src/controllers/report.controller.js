/**
 * @file Dashboard, reporting, and audit log controllers
 * Serves live MongoDB aggregations and read-only server-side audit logs.
 */
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getDashboardSummaryService, getReportService } from '../services/report.service.js';
import { getFinancialReportService } from '../services/financialReport.service.js';
import { listAuditLogsService } from '../services/auditLog.service.js';

export const getDashboardSummary = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Dashboard summary fetched.', await getDashboardSummaryService(req.tenantId, req.query, req.auth))
);

export const getFinancialReport = asyncHandler(async (req, res) => {
  const data = await getFinancialReportService(req.tenantId, req.params.section, req.query, req.auth);
  return ApiResponse.ok(res, `Financial report '${req.params.section}' fetched.`, data);
});

export const getReport = asyncHandler(async (req, res) => {
  const data = await getReportService(req.tenantId, req.params.type, req.query, req.auth);
  if (data === null) {
    throw new ApiError(404, `Unknown report type '${req.params.type}'.`);
  }
  return ApiResponse.ok(res, `Report '${req.params.type}' fetched.`, data);
});

export const listAuditLogs = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Audit logs fetched.', await listAuditLogsService(req.tenantId, req.query))
);
