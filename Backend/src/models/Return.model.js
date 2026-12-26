/** @file RETURN collection — Sales returns (vs SALES_INVOICE) and purchase returns (vs GRN). */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const returnItemSchema = new mongoose.Schema(
  {
    item_type: {
      type: String,
      required: true,
      enum: ['RAW_MATERIAL', 'FINISHED_GOOD'],
      uppercase: true,
      trim: true,
    },
    item_id: { type: String, required: true, trim: true },
    item_name: { type: String, trim: true, default: '' },
    roll_id: { type: String, trim: true, default: null },
    location_id: { type: String, trim: true, default: '' },
    quantity: { type: mongoose.Schema.Types.Decimal128, required: true },
    unit_price: { type: mongoose.Schema.Types.Decimal128, required: true },
    line_total: { type: mongoose.Schema.Types.Decimal128, required: true },
    qc_passed: { type: Boolean, default: true },
  },
  { _id: false }
);

const returnSchema = new mongoose.Schema(
  {
    return_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    return_number: { type: String, required: true, trim: true },
    return_type: {
      type: String,
      required: true,
      enum: ['SALES_RETURN', 'PURCHASE_RETURN'],
      uppercase: true,
      trim: true,
    },
    customer_id: { type: String, trim: true, default: null, index: true },
    supplier_id: { type: String, trim: true, default: null, index: true },
    source_type: {
      type: String,
      required: true,
      enum: ['SALES_INVOICE', 'GRN'],
      uppercase: true,
      trim: true,
    },
    source_id: { type: String, required: true, trim: true, index: true },
    return_date: { type: Date, required: true, default: Date.now },
    items_embedded: { type: [returnItemSchema], default: [] },
    total_amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      required: true,
      enum: ['DRAFT', 'APPROVED', 'COMPLETED', 'CANCELLED'],
      default: 'DRAFT',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'returns',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.total_amount = toNumber(ret.total_amount);
        if (Array.isArray(ret.items_embedded)) {
          ret.items_embedded = ret.items_embedded.map((i) => ({
            ...i,
            quantity: toNumber(i.quantity),
            unit_price: toNumber(i.unit_price),
            line_total: toNumber(i.line_total),
          }));
        }
        delete ret._id;
        return ret;
      },
    },
  }
);

returnSchema.index({ tenant_id: 1, return_number: 1 }, { unique: true });
returnSchema.index({ tenant_id: 1, branch_id: 1, return_type: 1, status: 1 });
returnSchema.index({ tenant_id: 1, source_type: 1, source_id: 1 });

export const ReturnDoc = mongoose.model('Return', returnSchema);
