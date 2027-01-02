/** @file SALES_ORDER collection — Customer sales order with embedded items_embedded lines. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const salesOrderItemSchema = new mongoose.Schema(
  {
    product_id: { type: String, required: true, trim: true },
    product_name: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, uppercase: true, default: '' },
    selling_unit: { type: String, trim: true, uppercase: true, default: '' },
    pieces_per_pack: { type: Number, default: 1, min: 1 },
    ordered_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    processed_qty: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    delivered_qty: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    default_unit_price: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    unit_price: { type: mongoose.Schema.Types.Decimal128, required: true },
    price_overridden: { type: Boolean, default: false },
    discount_amount: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    gst_rate: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    line_total: { type: mongoose.Schema.Types.Decimal128, required: true },
  },
  { _id: false }
);

const salesOrderSchema = new mongoose.Schema(
  {
    sales_order_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    customer_id: { type: String, required: true, trim: true, index: true },
    order_number: { type: String, required: true, trim: true },
    order_date: { type: Date, required: true, default: Date.now },
    expected_delivery_date: { type: Date, default: null },
    items_embedded: { type: [salesOrderItemSchema], default: [] },
    total_amount: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    status: {
      type: String,
      required: true,
      enum: ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION', 'FINISHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'PARTIALLY_RETURNED', 'RETURNED', 'CANCELLED'],
      default: 'DRAFT',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'sales_orders',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.total_amount = toNumber(ret.total_amount);
        if (Array.isArray(ret.items_embedded)) {
          ret.items_embedded = ret.items_embedded.map((i) => ({
            ...i,
            ordered_qty: toNumber(i.ordered_qty),
            processed_qty: toNumber(i.processed_qty),
            delivered_qty: toNumber(i.delivered_qty),
            pending_qty: Math.max(0, Number((toNumber(i.ordered_qty) - toNumber(i.delivered_qty)).toFixed(3))),
            unit_price: toNumber(i.unit_price),
            default_unit_price: toNumber(i.default_unit_price),
            discount_amount: toNumber(i.discount_amount),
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

salesOrderSchema.index({ tenant_id: 1, order_number: 1 }, { unique: true });
salesOrderSchema.index({ tenant_id: 1, branch_id: 1, status: 1 });
salesOrderSchema.index({ tenant_id: 1, customer_id: 1, order_date: -1 });

export const SalesOrder = mongoose.model('SalesOrder', salesOrderSchema);
