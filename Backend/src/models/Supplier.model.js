/** @file SUPPLIER collection — Tenant-scoped supplier/mill master records. */
import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    supplier_id: { type: String, required: true, unique: true, trim: true, index: true },
    supplier_code: { type: String, trim: true, uppercase: true, default: '', index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    supplier_name: { type: String, required: true, trim: true },
    contact_person: { type: String, trim: true, default: '' },
    supplier_type: {
      type: String,
      required: true,
      enum: ['MANUFACTURER', 'DISTRIBUTOR', 'TRADER', 'MILL', 'OTHER'],
      default: 'DISTRIBUTOR',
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
    payment_terms: { type: String, trim: true, default: '' },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'suppliers',
    timestamps: true,
    versionKey: false,
    toJSON: { transform(_doc, ret) { delete ret._id; return ret; } },
  }
);

supplierSchema.index({ tenant_id: 1, supplier_name: 1 });
supplierSchema.index({ tenant_id: 1, supplier_code: 1 }, { sparse: true });
supplierSchema.index({ tenant_id: 1, status: 1 });
supplierSchema.index({ tenant_id: 1, phone: 1 });
supplierSchema.index({ tenant_id: 1, GSTIN: 1 }, { sparse: true });

export const Supplier = mongoose.model('Supplier', supplierSchema);
