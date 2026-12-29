/** @file USER collection — Tenant users with bcrypt password_hash and embedded role assignments. */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { SYSTEM_ROLE_NAMES } from '../rbac/roles.js';

const roleAssignmentSchema = new mongoose.Schema(
  {
    role_id: {
      type: String,
      required: true,
      trim: true,
    },
    role_name: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    branch_id: {
      type: String,
      trim: true,
      default: null,
    },
    branch_scope: {
      type: String,
      required: true,
      enum: ['ALL', 'ASSIGNED'],
      default: 'ASSIGNED',
      uppercase: true,
    },
    assigned_permissions: {
      type: [String],
      default: [],
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    user_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    tenant_id: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    password_hash: {
      type: String,
      required: true,
      select: false,
    },
    // Separate AES-256-GCM encrypted credential for authorized admin recovery (never returned in normal APIs)
    password_enc: {
      type: String,
      default: null,
      select: false,
    },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      uppercase: true,
      trim: true,
    },
    role_assignments_embedded: {
      type: [roleAssignmentSchema],
      default: [],
    },
  },
  {
    collection: 'users',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password_hash;
        delete ret.password_enc;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password_hash;
        delete ret.password_enc;
        return ret;
      },
    },
  }
);

userSchema.index({ tenant_id: 1, email: 1 }, { unique: true });
userSchema.index({ tenant_id: 1, status: 1 });
userSchema.index({ tenant_id: 1, 'role_assignments_embedded.branch_id': 1 });

userSchema.methods.comparePassword = async function comparePassword(plainText) {
  return bcrypt.compare(plainText, this.password_hash);
};

export const User = mongoose.model('User', userSchema);
