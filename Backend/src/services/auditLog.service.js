/**
 * @file Immutable server-side audit logging service (AUDIT_LOG collection)
 * Records sensitive create/update/approve/cancel/stock/RBAC actions. Never editable via user APIs.
 */
import { AuditLog } from '../models/AuditLog.model.js';
import { generateId } from '../utils/generateId.js';
import { sessionOpt } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination } from '../utils/pagination.js';

export const logAudit = async ({
  tenantId,
  userId,
  action,
  module,
  recordId,
  session = null,
}) => {
  if (!tenantId || !userId) return null;
  const docs = await AuditLog.create(
    [
      {
        log_id: generateId('AUD'),
        tenant_id: tenantId,
        user_id: userId,
        action: String(action).toUpperCase(),
        module: String(module).toUpperCase(),
        record_id: String(recordId),
        created_at: new Date(),
      },
    ],
    sessionOpt(session)
  );
  return docs[0].toJSON();
};

export const listAuditLogsService = async (tenantId, query = {}) => {
  const { page, limit, skip, sort } = parsePagination(query, '-created_at');
  const filter = { tenant_id: tenantId };

  if (query.module) filter.module = String(query.module).toUpperCase();
  if (query.action) filter.action = String(query.action).toUpperCase();
  if (query.user_id) filter.user_id = String(query.user_id).trim();
  if (query.record_id) filter.record_id = String(query.record_id).trim();
  if (query.from_date || query.to_date) {
    filter.created_at = {};
    if (query.from_date) filter.created_at.$gte = new Date(query.from_date);
    if (query.to_date) filter.created_at.$lte = new Date(query.to_date);
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort(sort).skip(skip).limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return buildPaginatedResult(
    items.map((doc) => doc.toJSON()),
    total,
    { page, limit }
  );
};
