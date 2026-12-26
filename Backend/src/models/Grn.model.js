/** @file GRN collection — Goods Receipt Note against approved POs (triggers inbound QC). */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const grnItemSchema = new mongoose.Schema(
  {
    material_id: { type: String, required: true, trim: true },
    material_name: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, uppercase: true, default: '' },
    received_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    unit_price: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    is_roll_based: { type: Boolean, default: false },
    roll_numbers: { type: [String], default: [] },
    location_id: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const grnSchema = new mongoose.Schema(
  {
    grn_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    po_id: { type: String, required: true, trim: true, index: true },
    grn_number: { type: String, required: true, trim: true },
    received_date: { type: Date, required: true, default: Date.now },
    received_items_embedded: { type: [grnItemSchema], default: [] },
    supplier_bill_number: { type: String, required: true, trim: true },
    supplier_bill_date: { type: Date, required: true },
    bill_amount: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    status: {
      type: String,
      required: true,
      enum: ['PENDING_QC', 'PARTIALLY_QC_APPROVED', 'QC_APPROVED', 'REJECTED', 'CANCELLED'],
      default: 'PENDING_QC',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'grns',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.bill_amount = toNumber(ret.bill_amount);
        if (Array.isArray(ret.received_items_embedded)) {
          ret.received_items_embedded = ret.received_items_embedded.map((i) => ({
            ...i,
            received_qty: toNumber(i.received_qty),
            unit_price: toNumber(i.unit_price),
          }));
        }
        delete ret._id;
        return ret;
      },
    },
  }
);

grnSchema.index({ tenant_id: 1, grn_number: 1 }, { unique: true });
grnSchema.index({ tenant_id: 1, po_id: 1, supplier_bill_number: 1 }, { unique: true });
grnSchema.index({ tenant_id: 1, branch_id: 1, status: 1 });
grnSchema.index({ tenant_id: 1, received_date: -1 });

export const Grn = mongoose.model('Grn', grnSchema);
