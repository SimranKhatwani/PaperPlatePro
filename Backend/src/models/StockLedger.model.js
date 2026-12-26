/** @file STOCK_LEDGER collection — Immutable single source of truth for all inventory movements. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const stockLedgerSchema = new mongoose.Schema(
  {
    ledger_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    location_id: { type: String, required: true, trim: true, index: true },
    item_type: {
      type: String,
      required: true,
      enum: ['RAW_MATERIAL', 'FINISHED_GOOD'],
      uppercase: true,
      trim: true,
    },
    item_id: { type: String, required: true, trim: true, index: true },
    roll_id: { type: String, trim: true, default: null, index: true },
    transaction_type: {
      type: String,
      required: true,
      enum: [
        'IN',
        'OUT',
        'TRANSFER_IN',
        'TRANSFER_OUT',
        'PRODUCTION_CONSUMPTION',
        'PRODUCTION_OUTPUT',
        'QC_REJECTION',
        'SALES_RETURN',
        'PURCHASE_RETURN',
        'ADJUSTMENT',
      ],
      uppercase: true,
      trim: true,
    },
    source_type: { type: String, required: true, trim: true, uppercase: true },
    source_id: { type: String, required: true, trim: true, index: true },
    transaction_group_id: { type: String, trim: true, default: null, index: true },
    quantity_in: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    quantity_out: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    balance_qty: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0'),
    },
    transaction_date: { type: Date, required: true, default: Date.now, index: true },
    created_by: { type: String, required: true, trim: true },
  },
  {
    collection: 'stock_ledgers',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.quantity_in = toNumber(ret.quantity_in);
        ret.quantity_out = toNumber(ret.quantity_out);
        ret.balance_qty = toNumber(ret.balance_qty);
        delete ret._id;
        return ret;
      },
    },
  }
);

stockLedgerSchema.index({ tenant_id: 1, branch_id: 1, item_type: 1, item_id: 1, transaction_date: -1 });
stockLedgerSchema.index({ tenant_id: 1, branch_id: 1, location_id: 1, item_type: 1, item_id: 1 });
stockLedgerSchema.index({ tenant_id: 1, roll_id: 1, createdAt: -1 }, { sparse: true });
stockLedgerSchema.index({ tenant_id: 1, source_type: 1, source_id: 1 });

export const StockLedger = mongoose.model('StockLedger', stockLedgerSchema);
