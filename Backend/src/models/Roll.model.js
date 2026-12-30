/** @file ROLL collection — Individual raw material roll traceability records. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

// NOTE: Strictly no location_id on ROLL per ERD. Current location is derived from STOCK_LEDGER.
const rollSchema = new mongoose.Schema(
  {
    roll_id: { type: String, required: true, unique: true, trim: true, index: true },
    traceability_code: { type: String, trim: true, uppercase: true, default: '', index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    grn_id: { type: String, required: true, trim: true, default: 'MANUAL', index: true },
    supplier_id: { type: String, trim: true, default: null },
    batch_lot_no: { type: String, trim: true, default: '' },
    material_id: { type: String, required: true, trim: true, index: true },
    roll_number: { type: String, required: true, trim: true },
    received_date: { type: Date, default: Date.now },
    width_in: { type: Number, default: null, min: 0 },
    length_m: { type: Number, default: null, min: 0 },
    gross_weight: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    gsm_avg: { type: Number, default: null, min: 0 },
    notes: { type: String, trim: true, default: '' },
    is_active: { type: Boolean, default: true },
    received_weight: { type: mongoose.Schema.Types.Decimal128, required: true },
    consumed_weight: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    remaining_weight: { type: mongoose.Schema.Types.Decimal128, required: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING_QC', 'AVAILABLE', 'PARTIALLY_CONSUMED', 'CONSUMED', 'REJECTED', 'RETURNED'],
      default: 'PENDING_QC',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'rolls',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.received_weight = toNumber(ret.received_weight);
        ret.consumed_weight = toNumber(ret.consumed_weight);
        ret.remaining_weight = toNumber(ret.remaining_weight);
        ret.gross_weight = toNumber(ret.gross_weight);
        delete ret._id;
        return ret;
      },
    },
  }
);

rollSchema.index({ tenant_id: 1, roll_number: 1 }, { unique: true });
rollSchema.index({ tenant_id: 1, branch_id: 1, material_id: 1, status: 1 });

export const Roll = mongoose.model('Roll', rollSchema);
