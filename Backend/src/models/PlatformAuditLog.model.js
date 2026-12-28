/**
 * @file PLATFORM_AUDIT_LOG collection — immutable audit trail for Super Admin governance actions.
 * Kept separate from tenant AUDIT_LOG so platform actions never mix with tenant-scoped logs.
 */
import mongoose from 'mongoose';

const platformAuditLogSchema = new mongoose.Schema(
  {
    log_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    actor_id: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    actor_email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    target_type: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    target_id: {
      type: String,
      required: true,
      trim: true,
    },
    details: {
      type: String,
      trim: true,
      default: '',
    },
    created_at: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
  },
  {
    collection: 'platform_audit_logs',
    timestamps: false,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        return ret;
      },
    },
  }
);

export const PlatformAuditLog = mongoose.model('PlatformAuditLog', platformAuditLogSchema);
