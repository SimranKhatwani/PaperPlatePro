/** @file PACKAGING collection — Moves QC-passed finished goods into saleable inventory. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const packagingSchema = new mongoose.Schema(
  {
    packaging_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    production_id: { type: String, required: true, trim: true, index: true },
    location_id: { type: String, required: true, trim: true, index: true },
    packed_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    packaging_type: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'CARTON',
    },
    packaging_date: { type: Date, required: true, default: Date.now },
    status: {
      type: String,
      required: true,
      enum: ['PACKED', 'CANCELLED'],
      default: 'PACKED',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'packagings',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.packed_qty = toNumber(ret.packed_qty);
        delete ret._id;
        return ret;
      },
    },
  }
);

packagingSchema.index({ tenant_id: 1, branch_id: 1, production_id: 1 });
packagingSchema.index({ tenant_id: 1, packaging_date: -1 });

export const Packaging = mongoose.model('Packaging', packagingSchema);
