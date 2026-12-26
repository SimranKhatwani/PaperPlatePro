/** @file PAYMENT collection — Customer receipts & supplier payments with allocations_embedded. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const allocationSchema = new mongoose.Schema(
  {
    document_type: {
      type: String,
      required: true,
      enum: ['SALES_INVOICE', 'GRN'],
      uppercase: true,
      trim: true,
    },
    document_id: { type: String, required: true, trim: true },
    allocated_amount: { type: mongoose.Schema.Types.Decimal128, required: true },
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    payment_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    customer_id: { type: String, trim: true, default: null, index: true },
    supplier_id: { type: String, trim: true, default: null, index: true },
    payment_type: {
      type: String,
      required: true,
      enum: ['CUSTOMER_RECEIPT', 'SUPPLIER_PAYMENT'],
      uppercase: true,
      trim: true,
    },
    allocations_embedded: { type: [allocationSchema], default: [] },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    payment_mode: {
      type: String,
      required: true,
      enum: ['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'CARD', 'OTHER'],
      uppercase: true,
      trim: true,
    },
    payment_date: { type: Date, required: true, default: Date.now },
    status: {
      type: String,
      required: true,
      enum: ['POSTED', 'CANCELLED'],
      default: 'POSTED',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'payments',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.amount = toNumber(ret.amount);
        if (Array.isArray(ret.allocations_embedded)) {
          ret.allocations_embedded = ret.allocations_embedded.map((a) => ({
            ...a,
            allocated_amount: toNumber(a.allocated_amount),
          }));
        }
        const totalAllocated = (ret.allocations_embedded || []).reduce(
          (sum, a) => sum + Number(a.allocated_amount || 0),
          0
        );
        ret.allocated_amount = Number(totalAllocated.toFixed(2));
        ret.unallocated_amount = Number(Math.max(0, ret.amount - totalAllocated).toFixed(2));
        delete ret._id;
        return ret;
      },
    },
  }
);

paymentSchema.index({ tenant_id: 1, branch_id: 1, payment_type: 1, status: 1 });
paymentSchema.index({ tenant_id: 1, payment_date: -1 });
paymentSchema.index({ tenant_id: 1, 'allocations_embedded.document_id': 1 });

export const Payment = mongoose.model('Payment', paymentSchema);
