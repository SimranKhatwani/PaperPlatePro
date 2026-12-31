/** @file FINISHED_GOOD collection — Finished product master with embedded BOM_embedded array. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const bomItemSchema = new mongoose.Schema(
  {
    material_id: { type: String, required: true, trim: true },
    material_name: { type: String, trim: true, default: '' },
    quantity_per_unit: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
    },
    unit: { type: String, required: true, trim: true, uppercase: true },
    wastage_percent: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
  },
  { _id: false }
);

const finishedGoodSchema = new mongoose.Schema(
  {
    product_id: { type: String, required: true, unique: true, trim: true, index: true },
    item_code: { type: String, trim: true, uppercase: true, default: '', index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    product_name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    category: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true, uppercase: true },
    base_unit: { type: String, trim: true, uppercase: true, default: 'PCS' },
    selling_unit: {
      type: String,
      enum: ['PCS', 'PACK', 'BOX', 'BUNDLE'],
      default: 'PCS',
      uppercase: true,
      trim: true,
    },
    pieces_per_pack: {
      type: Number,
      default: 1,
      min: 1,
    },
    size: { type: String, trim: true, default: '' },
    HSN: { type: String, trim: true, default: '' },
    GST_rate: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    price_per_unit: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      uppercase: true,
      trim: true,
    },
    BOM_embedded: { type: [bomItemSchema], default: [] },
  },
  {
    collection: 'finished_goods',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.GST_rate = toNumber(ret.GST_rate);
        if (Array.isArray(ret.BOM_embedded)) {
          ret.BOM_embedded = ret.BOM_embedded.map((b) => ({
            ...b,
            quantity_per_unit: toNumber(b.quantity_per_unit),
            wastage_percent: toNumber(b.wastage_percent),
          }));
        }
        delete ret._id;
        return ret;
      },
    },
  }
);

finishedGoodSchema.index({ tenant_id: 1, product_name: 1 }, { unique: true });
finishedGoodSchema.index({ tenant_id: 1, item_code: 1 }, { sparse: true });
finishedGoodSchema.index({ tenant_id: 1, category: 1 });

export const FinishedGood = mongoose.model('FinishedGood', finishedGoodSchema);
