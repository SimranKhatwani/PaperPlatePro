/** @file STOCK_LOCATION collection — Branch-scoped warehouse/store/WIP locations. */
import mongoose from 'mongoose';

const stockLocationSchema = new mongoose.Schema(
  {
    location_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    location_name: { type: String, required: true, trim: true },
    location_code: { type: String, required: true, trim: true, uppercase: true },
    location_type: {
      type: String,
      required: true,
      enum: ['RAW_MATERIAL_STORE', 'WIP', 'FINISHED_GOODS_STORE', 'QUARANTINE', 'SCRAP', 'OTHER'],
      default: 'RAW_MATERIAL_STORE',
      uppercase: true,
      trim: true,
    },
    description: { type: String, trim: true, default: '' },
    is_active: { type: Boolean, required: true, default: true },
  },
  {
    collection: 'stock_locations',
    timestamps: true,
    versionKey: false,
    toJSON: { transform(_doc, ret) { delete ret._id; return ret; } },
  }
);

stockLocationSchema.index({ tenant_id: 1, branch_id: 1, location_code: 1 }, { unique: true });
stockLocationSchema.index({ tenant_id: 1, branch_id: 1, is_active: 1 });

export const StockLocation = mongoose.model('StockLocation', stockLocationSchema);
