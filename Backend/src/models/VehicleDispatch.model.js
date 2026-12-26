/** @file VEHICLE_DISPATCH collection — Dispatch header referencing customer invoices. */
import mongoose from 'mongoose';

const invoiceRefSchema = new mongoose.Schema(
  {
    invoice_id: { type: String, required: true, trim: true },
    invoice_number: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const vehicleDispatchSchema = new mongoose.Schema(
  {
    dispatch_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    customer_id: { type: String, required: true, trim: true, index: true },
    dispatch_number: { type: String, required: true, trim: true },
    vehicle_number: { type: String, required: true, trim: true, uppercase: true },
    driver_name: { type: String, required: true, trim: true },
    driver_phone: { type: String, required: true, trim: true },
    dispatch_date: { type: Date, required: true, default: Date.now },
    invoice_references_embedded: { type: [invoiceRefSchema], default: [] },
    status: {
      type: String,
      required: true,
      enum: ['SCHEDULED', 'DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'],
      default: 'DISPATCHED',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'vehicle_dispatches',
    timestamps: true,
    versionKey: false,
    toJSON: { transform(_doc, ret) { delete ret._id; return ret; } },
  }
);

vehicleDispatchSchema.index({ tenant_id: 1, dispatch_number: 1 }, { unique: true });
vehicleDispatchSchema.index({ tenant_id: 1, branch_id: 1, status: 1 });
vehicleDispatchSchema.index({ tenant_id: 1, customer_id: 1, dispatch_date: -1 });

export const VehicleDispatch = mongoose.model('VehicleDispatch', vehicleDispatchSchema);
