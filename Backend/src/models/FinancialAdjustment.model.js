/** @file FINANCIAL_ADJUSTMENT collection — Customer/supplier credit & debit notes with GST. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const financialAdjustmentSchema = new mongoose.Schema(
  {
    adjustment_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    customer_id: { type: String, trim: true, default: null, index: true },
    supplier_id: { type: String, trim: true, default: null, index: true },
    adjustment_number: { type: String, required: true, trim: true },
    adjustment_type: {
      type: String,
      required: true,
      enum: ['CUSTOMER_CREDIT', 'CUSTOMER_DEBIT', 'SUPPLIER_CREDIT', 'SUPPLIER_DEBIT'],
      uppercase: true,
      trim: true,
    },
    reference_type: {
      type: String,
      required: true,
      enum: ['SALES_INVOICE', 'GRN', 'PO', 'RETURN', 'PAYMENT', 'GENERAL'],
      uppercase: true,
      trim: true,
    },
    reference_id: { type: String, required: true, trim: true, index: true },
    adjustment_date: { type: Date, required: true, default: Date.now },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    taxable_amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    CGST: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    SGST: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    IGST: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      required: true,
      enum: ['DRAFT', 'POSTED', 'CANCELLED'],
      default: 'DRAFT',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'financial_adjustments',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.amount = toNumber(ret.amount);
        ret.taxable_amount = toNumber(ret.taxable_amount);
        ret.CGST = toNumber(ret.CGST);
        ret.SGST = toNumber(ret.SGST);
        ret.IGST = toNumber(ret.IGST);
        delete ret._id;
        return ret;
      },
    },
  }
);

financialAdjustmentSchema.index({ tenant_id: 1, adjustment_number: 1 }, { unique: true });
financialAdjustmentSchema.index({ tenant_id: 1, branch_id: 1, adjustment_type: 1, status: 1 });

export const FinancialAdjustment = mongoose.model('FinancialAdjustment', financialAdjustmentSchema);
