/** @file CUSTOMER collection — Tenant-scoped customer master records. */
import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    customer_id: { type: String, required: true, unique: true, trim: true, index: true },
    customer_code: { type: String, trim: true, uppercase: true, default: '', index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    customer_name: { type: String, required: true, trim: true },
    contact_person: { type: String, trim: true, default: '' },
    customer_type: {
      type: String,
      required: true,
      enum: ['WHOLESALER', 'RETAILER', 'DISTRIBUTOR', 'CORPORATE', 'WALK_IN'],
      default: 'WHOLESALER',
      uppercase: true,
      trim: true,
    },
    GSTIN: { type: String, trim: true, uppercase: true, default: '' },
    PAN: { type: String, trim: true, uppercase: true, default: '' },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true, default: '' },
    city: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    credit_limit: { type: Number, default: 0, min: 0 },
    payment_terms: { type: String, trim: true, default: '' },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'LEAD', 'INACTIVE'],
      default: 'ACTIVE',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'customers',
    timestamps: true,
    versionKey: false,
    toJSON: { transform(_doc, ret) { delete ret._id; return ret; } },
  }
);

customerSchema.index({ tenant_id: 1, customer_name: 1 });
customerSchema.index({ tenant_id: 1, customer_code: 1 }, { sparse: true });
customerSchema.index({ tenant_id: 1, status: 1 });
customerSchema.index({ tenant_id: 1, phone: 1 });
customerSchema.index({ tenant_id: 1, GSTIN: 1 }, { sparse: true });

export const Customer = mongoose.model('Customer', customerSchema);
