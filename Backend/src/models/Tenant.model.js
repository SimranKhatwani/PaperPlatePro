/** @file TENANT collection — Organization/company master record for multi-tenant isolation. */
import mongoose from 'mongoose';

const tenantSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    business_name: {
      type: String,
      required: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    GSTIN: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    PAN: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      uppercase: true,
      trim: true,
      index: true,
    },
  },
  {
    collection: 'tenants',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        return ret;
      },
    },
  }
);

tenantSchema.index({ GSTIN: 1 }, { sparse: true });

export const Tenant = mongoose.model('Tenant', tenantSchema);
