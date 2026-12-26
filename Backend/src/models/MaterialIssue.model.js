/** @file MATERIAL_ISSUE collection — Raw materials/rolls issued against a work order. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const issuedMaterialSchema = new mongoose.Schema(
  {
    material_id: { type: String, required: true, trim: true },
    material_name: { type: String, trim: true, default: '' },
    roll_id: { type: String, trim: true, default: null },
    location_id: { type: String, required: true, trim: true },
    issued_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    unit: { type: String, trim: true, uppercase: true, default: '' },
  },
  { _id: false }
);

const materialIssueSchema = new mongoose.Schema(
  {
    issue_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    work_order_id: { type: String, required: true, trim: true, index: true },
    materials_embedded: { type: [issuedMaterialSchema], default: [] },
    issue_date: { type: Date, required: true, default: Date.now },
    status: {
      type: String,
      required: true,
      enum: ['ISSUED', 'CANCELLED'],
      default: 'ISSUED',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'material_issues',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        if (Array.isArray(ret.materials_embedded)) {
          ret.materials_embedded = ret.materials_embedded.map((m) => ({
            ...m,
            issued_qty: toNumber(m.issued_qty),
          }));
        }
        delete ret._id;
        return ret;
      },
    },
  }
);

materialIssueSchema.index({ tenant_id: 1, branch_id: 1, work_order_id: 1 });
materialIssueSchema.index({ tenant_id: 1, issue_date: -1 });

export const MaterialIssue = mongoose.model('MaterialIssue', materialIssueSchema);
