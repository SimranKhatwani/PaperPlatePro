/** @file DELIVERY_REGISTER collection — Delivery tracking records linked to vehicle dispatches. */
import mongoose from 'mongoose';

const deliveryRegisterSchema = new mongoose.Schema(
  {
    delivery_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    dispatch_id: { type: String, required: true, trim: true, index: true },
    customer_id: { type: String, required: true, trim: true, index: true },
    delivery_number: { type: String, required: true, trim: true },
    delivery_date: { type: Date, required: true, default: Date.now },
    delivery_address: { type: String, required: true, trim: true },
    receiver_name: { type: String, required: true, trim: true },
    receiver_phone: { type: String, required: true, trim: true },
    delivery_status: {
      type: String,
      required: true,
      enum: ['PENDING', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'DELIVERED', 'FAILED'],
      default: 'PENDING',
      uppercase: true,
      trim: true,
    },
    delivered_qty: { type: Number, default: null, min: 0 },
    remarks: { type: String, trim: true, default: '' },
  },
  {
    collection: 'delivery_registers',
    timestamps: true,
    versionKey: false,
    toJSON: { transform(_doc, ret) { delete ret._id; return ret; } },
  }
);

deliveryRegisterSchema.index({ tenant_id: 1, delivery_number: 1 }, { unique: true });
deliveryRegisterSchema.index({ tenant_id: 1, branch_id: 1, delivery_status: 1 });
deliveryRegisterSchema.index({ tenant_id: 1, dispatch_id: 1 });

export const DeliveryRegister = mongoose.model('DeliveryRegister', deliveryRegisterSchema);
