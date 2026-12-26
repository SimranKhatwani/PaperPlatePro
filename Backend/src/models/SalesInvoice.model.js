/** @file SALES_INVOICE collection — GST sales invoice with CGST/SGST/IGST and embedded items. */
import mongoose from 'mongoose';
import { toNumber } from '../utils/pagination.js';

const invoiceItemSchema = new mongoose.Schema(
  {
    product_id: { type: String, required: true, trim: true },
    product_name: { type: String, trim: true, default: '' },
    HSN: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, uppercase: true, default: '' },
    quantity: { type: mongoose.Schema.Types.Decimal128, required: true },
    unit_price: { type: mongoose.Schema.Types.Decimal128, required: true },
    taxable_amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    gst_rate: { type: mongoose.Schema.Types.Decimal128, required: true },
    cgst: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    sgst: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    igst: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    line_total: { type: mongoose.Schema.Types.Decimal128, required: true },
  },
  { _id: false }
);

const salesInvoiceSchema = new mongoose.Schema(
  {
    invoice_id: { type: String, required: true, unique: true, trim: true, index: true },
    tenant_id: { type: String, required: true, trim: true, index: true },
    branch_id: { type: String, required: true, trim: true, index: true },
    customer_id: { type: String, required: true, trim: true, index: true },
    sales_order_id: { type: String, trim: true, default: null, index: true },
    invoice_number: { type: String, required: true, trim: true },
    invoice_date: { type: Date, required: true, default: Date.now },
    items_embedded: { type: [invoiceItemSchema], default: [] },
    taxable_amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    CGST: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    SGST: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    IGST: { type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') },
    grand_total: { type: mongoose.Schema.Types.Decimal128, required: true },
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
    collection: 'sales_invoices',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.taxable_amount = toNumber(ret.taxable_amount);
        ret.CGST = toNumber(ret.CGST);
        ret.SGST = toNumber(ret.SGST);
        ret.IGST = toNumber(ret.IGST);
        ret.grand_total = toNumber(ret.grand_total);
        if (Array.isArray(ret.items_embedded)) {
          ret.items_embedded = ret.items_embedded.map((i) => ({
            ...i,
            quantity: toNumber(i.quantity),
            unit_price: toNumber(i.unit_price),
            taxable_amount: toNumber(i.taxable_amount),
            gst_rate: toNumber(i.gst_rate),
            cgst: toNumber(i.cgst),
            sgst: toNumber(i.sgst),
            igst: toNumber(i.igst),
            line_total: toNumber(i.line_total),
          }));
        }
        delete ret._id;
        return ret;
      },
    },
  }
);

salesInvoiceSchema.index({ tenant_id: 1, invoice_number: 1 }, { unique: true });
salesInvoiceSchema.index({ tenant_id: 1, branch_id: 1, status: 1 });
salesInvoiceSchema.index({ tenant_id: 1, customer_id: 1, invoice_date: -1 });

export const SalesInvoice = mongoose.model('SalesInvoice', salesInvoiceSchema);
