/** @file PURCHASE_ORDER collection — Supplier PO header with embedded items_embedded lines. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const poItemSchema = new mongoose.Schema(
  {
    material_id: { type: String, required: true, trim: true },
    material_name: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, uppercase: true, default: '' },
    ordered_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    received_qty: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    unit_price: { type: mongoose.Schema.Types.Decimal128, required: true },
    gst_rate: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    line_total: { type: mongoose.Schema.Types.Decimal128, required: true },
  },
  { _id: false }
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    po_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    supplier_id: { type: String, required: true, trim: true, index: true },
    po_number: { type: String, required: true, trim: true },
    po_date: { type: Date, required: true, default: Date.now },
    expected_delivery_date: { type: Date, default: null },
    delivery_location: { type: String, trim: true, default: '' },
    gst_treatment: { type: String, enum: ['TAXABLE', 'EXEMPT'], default: 'TAXABLE' },
    discount_type: { type: String, enum: ['FIXED', 'PERCENT'], default: 'FIXED' },
    discount_value: { type: Number, default: 0, min: 0 },
    freight_charges: { type: Number, default: 0, min: 0 },
    insurance_charges: { type: Number, default: 0, min: 0 },
    other_charges_label: { type: String, trim: true, default: '' },
    other_charges_amount: { type: Number, default: 0, min: 0 },
    auto_round_off: { type: Boolean, default: true },
    items_embedded: { type: [poItemSchema], default: [] },
    subtotal_amount: { type: Number, default: 0, min: 0 },
    taxable_amount: { type: Number, default: 0, min: 0 },
    gst_amount: { type: Number, default: 0, min: 0 },
    round_off_amount: { type: Number, default: 0 },
    total_amount: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    status: {
      type: String,
      required: true,
      enum: ['DRAFT', 'APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
      default: 'DRAFT',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'purchase_orders',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.total_amount = toNumber(ret.total_amount);
        if (Array.isArray(ret.items_embedded)) {
          ret.items_embedded = ret.items_embedded.map((i) => ({
            ...i,
            ordered_qty: toNumber(i.ordered_qty),
            received_qty: toNumber(i.received_qty),
            pending_qty: Math.max(0, Number((toNumber(i.ordered_qty) - toNumber(i.received_qty)).toFixed(3))),
            unit_price: toNumber(i.unit_price),
            gst_rate: toNumber(i.gst_rate),
            line_total: toNumber(i.line_total),
          }));
        }
        delete ret._id;
        return ret;
      },
    },
  }
);

purchaseOrderSchema.index({ tenant_id: 1, po_number: 1 }, { unique: true });
purchaseOrderSchema.index({ tenant_id: 1, branch_id: 1, status: 1 });
purchaseOrderSchema.index({ tenant_id: 1, supplier_id: 1, po_date: -1 });

export const PurchaseOrder = mongoose.model('PurchaseOrder', purchaseOrderSchema);
