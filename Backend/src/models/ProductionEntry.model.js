/** @file PRODUCTION_ENTRY collection — Actual produced quantities awaiting outbound QC. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const productionEntrySchema = new mongoose.Schema(
  {
    production_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    work_order_id: { type: String, required: true, trim: true, index: true },
    produced_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    rejected_qty: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    sent_to_qc_qty: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    notes: { type: String, trim: true, default: '' },
    production_date: { type: Date, required: true, default: Date.now },
    status: {
      type: String,
      required: true,
      enum: ['PENDING_QC', 'PARTIALLY_QC_APPROVED', 'QC_APPROVED', 'REJECTED', 'PACKED', 'CANCELLED'],
      default: 'PENDING_QC',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'production_entries',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.produced_qty = toNumber(ret.produced_qty);
        ret.rejected_qty = toNumber(ret.rejected_qty);
        ret.sent_to_qc_qty = toNumber(ret.sent_to_qc_qty);
        delete ret._id;
        return ret;
      },
    },
  }
);

productionEntrySchema.index({ tenant_id: 1, branch_id: 1, work_order_id: 1 });
productionEntrySchema.index({ tenant_id: 1, branch_id: 1, status: 1 });
productionEntrySchema.index({ tenant_id: 1, production_date: -1 });

export const ProductionEntry = mongoose.model('ProductionEntry', productionEntrySchema);
