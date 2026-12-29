/** @file RAW_MATERIAL collection — Raw material master (stock derived from STOCK_LEDGER, never stored here). */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const rawMaterialSchema = new mongoose.Schema(
  {
    material_id: { type: String, required: true, unique: true, trim: true, index: true },
    item_code: { type: String, trim: true, uppercase: true, default: '', index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    material_name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    category: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true, uppercase: true },
    default_location: { type: String, trim: true, default: '' },
    HSN: { type: String, trim: true, default: '' },
    GST_rate: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    reorder_level: {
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
  },
  {
    collection: 'raw_materials',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.GST_rate = toNumber(ret.GST_rate);
        ret.reorder_level = toNumber(ret.reorder_level);
        delete ret._id;
        return ret;
      },
    },
  }
);

rawMaterialSchema.index({ tenant_id: 1, material_name: 1 }, { unique: true });
rawMaterialSchema.index({ tenant_id: 1, item_code: 1 }, { sparse: true });
rawMaterialSchema.index({ tenant_id: 1, category: 1 });

export const RawMaterial = mongoose.model('RawMaterial', rawMaterialSchema);
