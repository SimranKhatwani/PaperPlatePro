/** @file QC_INSPECTION collection — Inbound (GRN) and outbound (production) quality inspections. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const qcInspectionSchema = new mongoose.Schema(
  {
    qc_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    qc_type: {
      type: String,
      required: true,
      enum: ['INBOUND', 'OUTBOUND'],
      uppercase: true,
      trim: true,
    },
    grn_id: { type: String, trim: true, default: null, index: true },
    work_order_id: { type: String, trim: true, default: null, index: true },
    production_id: { type: String, trim: true, default: null, index: true },
    inspection_date: { type: Date, default: Date.now },
    inspected_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    passed_qty: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    rejected_qty: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    remarks: { type: String, trim: true, default: '' },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'],
      default: 'PENDING',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'qc_inspections',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.inspected_qty = toNumber(ret.inspected_qty);
        ret.passed_qty = toNumber(ret.passed_qty);
        ret.rejected_qty = toNumber(ret.rejected_qty);
        delete ret._id;
        return ret;
      },
    },
  }
);

qcInspectionSchema.index({ tenant_id: 1, branch_id: 1, qc_type: 1, status: 1 });
qcInspectionSchema.index({ tenant_id: 1, createdAt: -1 });

export const QcInspection = mongoose.model('QcInspection', qcInspectionSchema);
