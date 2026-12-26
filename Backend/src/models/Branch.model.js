/** @file BRANCH collection — Physical plants/units owned by a tenant (unique name per tenant). */
import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema(
  {
    branch_id: {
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
    branch_name: {
      type: String,
      required: true,
      trim: true,
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
    GSTIN: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    is_active: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  {
    collection: 'branches',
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

branchSchema.index({ tenant_id: 1, branch_name: 1 }, { unique: true });
branchSchema.index({ tenant_id: 1, is_active: 1 });

export const Branch = mongoose.model('Branch', branchSchema);
