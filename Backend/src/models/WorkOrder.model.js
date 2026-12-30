/** @file WORK_ORDER collection — Production order with immutable BOM_snapshot_embedded. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const productionItemSchema = new mongoose.Schema(
  {
    product_id: { type: String, required: true, trim: true },
    product_name: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, uppercase: true, default: '' },
    planned_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    produced_qty: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    packed_qty: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
  },
  { _id: false }
);

const bomSnapshotItemSchema = new mongoose.Schema(
  {
    product_id: { type: String, required: true, trim: true },
    material_id: { type: String, required: true, trim: true },
    material_name: { type: String, trim: true, default: '' },
    quantity_per_unit: { type: mongoose.Schema.Types.Decimal128, required: true },
    unit: { type: String, trim: true, uppercase: true, default: '' },
    wastage_percent: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    required_qty: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
  },
  { _id: false }
);

const workOrderSchema = new mongoose.Schema(
  {
    work_order_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    sales_order_id: { type: String, trim: true, default: null, index: true },
    work_order_number: { type: String, required: true, trim: true },
    work_order_date: { type: Date, default: Date.now },
    target_completion_date: { type: Date, default: null },
    priority: {
      type: String,
      enum: ['LOW', 'NORMAL', 'HIGH', 'URGENT'],
      default: 'NORMAL',
      uppercase: true,
      trim: true,
    },
    production_shift: {
      type: String,
      enum: ['MORNING', 'EVENING', 'NIGHT'],
      default: 'MORNING',
      uppercase: true,
      trim: true,
    },
    production_notes: { type: String, trim: true, default: '' },
    internal_remarks: { type: String, trim: true, default: '' },
    is_draft: { type: Boolean, default: false },
    production_items_embedded: { type: [productionItemSchema], default: [] },
    BOM_snapshot_embedded: { type: [bomSnapshotItemSchema], default: [] },
    planned_qty: { type: mongoose.Schema.Types.Decimal128, required: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'WORK_IN_PROCESS', 'PACKAGING', 'COMPLETED', 'CANCELLED'],
      default: 'PENDING',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'work_orders',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.planned_qty = toNumber(ret.planned_qty);
        if (Array.isArray(ret.production_items_embedded)) {
          ret.production_items_embedded = ret.production_items_embedded.map((i) => ({
            ...i,
            planned_qty: toNumber(i.planned_qty),
            produced_qty: toNumber(i.produced_qty),
            packed_qty: toNumber(i.packed_qty),
          }));
        }
        if (Array.isArray(ret.BOM_snapshot_embedded)) {
          ret.BOM_snapshot_embedded = ret.BOM_snapshot_embedded.map((b) => ({
            ...b,
            quantity_per_unit: toNumber(b.quantity_per_unit),
            wastage_percent: toNumber(b.wastage_percent),
            required_qty: toNumber(b.required_qty),
          }));
        }
        delete ret._id;
        return ret;
      },
    },
  }
);

workOrderSchema.index({ tenant_id: 1, work_order_number: 1 }, { unique: true });
workOrderSchema.index({ tenant_id: 1, branch_id: 1, status: 1 });

export const WorkOrder = mongoose.model('WorkOrder', workOrderSchema);
