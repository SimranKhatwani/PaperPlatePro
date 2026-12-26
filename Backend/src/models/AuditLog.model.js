/** @file AUDIT_LOG collection — Immutable server-side trail of critical system actions. */
import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    log_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    user_id: { type: String, required: true, trim: true, index: true },
    action: { type: String, required: true, trim: true, uppercase: true },
    module: { type: String, required: true, trim: true, uppercase: true },
    record_id: { type: String, required: true, trim: true },
    created_at: { type: Date, required: true, default: Date.now, index: true },
  },
  {
    collection: 'audit_logs',
    timestamps: false,
    versionKey: false,
    toJSON: { transform(_doc, ret) { delete ret._id; return ret; } },
  }
);

auditLogSchema.index({ tenant_id: 1, module: 1, created_at: -1 });
auditLogSchema.index({ tenant_id: 1, record_id: 1 });

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
