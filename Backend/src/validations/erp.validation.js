/**
 * @file Zod validation schemas for all ERP business module endpoints.
 */
import { z } from 'zod';

const posNum = z.coerce.number().positive('Must be greater than 0');
const nonNegNum = z.coerce.number().min(0, 'Must be 0 or greater');
const tenDigitPhone = z.string().trim().regex(/^\d{10}$/, 'Phone number must be exactly 10 digits.');

// Customers
export const createCustomerSchema = {
  body: z.object({
    customer_code: z.string().trim().max(30).optional(),
    customer_name: z.string().trim().min(2).max(160),
    contact_person: z.string().trim().max(120).optional(),
    customer_type: z.enum(['WHOLESALER', 'RETAILER', 'DISTRIBUTOR', 'CORPORATE', 'WALK_IN']).optional(),
    GSTIN: z.string().trim().max(20).optional(),
    PAN: z.string().trim().max(15).optional(),
    phone: tenDigitPhone,
    email: z.string().trim().email().or(z.literal('')).optional(),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    address: z.string().trim().max(300).optional(),
    credit_limit: nonNegNum.optional(),
    payment_terms: z.string().trim().max(60).optional(),
    status: z.enum(['ACTIVE', 'LEAD', 'INACTIVE']).optional(),
  }),
};

export const updateCustomerSchema = {
  body: createCustomerSchema.body.partial(),
};

export const statusActiveInactiveSchema = {
  body: z.object({ status: z.enum(['ACTIVE', 'LEAD', 'INACTIVE']) }),
};

// Suppliers
export const createSupplierSchema = {
  body: z.object({
    supplier_code: z.string().trim().max(30).optional(),
    supplier_name: z.string().trim().min(2).max(160),
    contact_person: z.string().trim().max(120).optional(),
    supplier_type: z.enum(['MANUFACTURER', 'DISTRIBUTOR', 'TRADER', 'MILL', 'OTHER']).optional(),
    GSTIN: z.string().trim().max(20).optional(),
    PAN: z.string().trim().max(15).optional(),
    phone: tenDigitPhone,
    email: z.string().trim().email().or(z.literal('')).optional(),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    address: z.string().trim().max(300).optional(),
    payment_terms: z.string().trim().max(60).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  }),
};

export const updateSupplierSchema = {
  body: createSupplierSchema.body.partial(),
};

// Raw Materials
export const createRawMaterialSchema = {
  body: z.object({
    item_code: z.string().trim().max(30).optional(),
    material_name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(300).optional(),
    category: z.string().trim().min(1).max(80),
    unit: z.string().trim().min(1).max(20),
    default_location: z.string().trim().max(120).optional(),
    HSN: z.string().trim().max(20).optional(),
    GST_rate: nonNegNum.max(100).optional(),
    reorder_level: nonNegNum.optional(),
    price_per_unit: nonNegNum.optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  }),
};

export const updateRawMaterialSchema = {
  body: createRawMaterialSchema.body.partial(),
};

// Finished Goods & BOM
const bomItemZod = z.object({
  material_id: z.string().trim().min(1),
  quantity_per_unit: posNum,
  unit: z.string().trim().min(1).max(20).optional(),
  wastage_percent: nonNegNum.max(100).optional(),
});

export const createFinishedGoodSchema = {
  body: z.object({
    item_code: z.string().trim().max(30).optional(),
    product_name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(300).optional(),
    category: z.string().trim().min(1).max(80),
    unit: z.string().trim().min(1).max(20),
    base_unit: z.string().trim().min(1).max(20).optional(),
    selling_unit: z.enum(['PCS', 'PACK', 'BOX', 'BUNDLE']).optional(),
    pieces_per_pack: z.coerce.number().int().min(1).optional(),
    size: z.string().trim().max(60).optional(),
    HSN: z.string().trim().max(20).optional(),
    GST_rate: nonNegNum.max(100).optional(),
    price_per_unit: nonNegNum.optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    BOM_embedded: z.array(bomItemZod).optional(),
  }),
};

export const updateFinishedGoodSchema = {
  body: createFinishedGoodSchema.body.partial(),
};

export const upsertBomSchema = { body: bomItemZod };

// Stock Locations, Transfers, Adjustments
export const createLocationSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    location_name: z.string().trim().min(2).max(120),
    location_code: z.string().trim().min(1).max(30),
    location_type: z.enum(['RAW_MATERIAL_STORE', 'WIP', 'FINISHED_GOODS_STORE', 'QUARANTINE', 'SCRAP', 'OTHER']).optional(),
    description: z.string().trim().max(300).optional(),
    is_active: z.boolean().optional(),
  }),
};

export const updateLocationSchema = {
  body: z.object({
    location_name: z.string().trim().min(2).max(120).optional(),
    location_type: z.enum(['RAW_MATERIAL_STORE', 'WIP', 'FINISHED_GOODS_STORE', 'QUARANTINE', 'SCRAP', 'OTHER']).optional(),
    description: z.string().trim().max(300).optional(),
    is_active: z.boolean().optional(),
  }).refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided for update.' }),
};

export const transferStockSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    from_location_id: z.string().trim().min(1),
    to_location_id: z.string().trim().min(1),
    item_type: z.enum(['RAW_MATERIAL', 'FINISHED_GOOD']),
    item_id: z.string().trim().min(1),
    roll_id: z.string().trim().nullable().optional(),
    quantity: posNum,
  }),
};

export const adjustStockSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    location_id: z.string().trim().min(1),
    item_type: z.enum(['RAW_MATERIAL', 'FINISHED_GOOD']),
    item_id: z.string().trim().min(1),
    roll_id: z.string().trim().nullable().optional(),
    direction: z.enum(['IN', 'OUT']),
    quantity: posNum,
  }),
};

// Purchase Orders & GRN
export const createPoSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    supplier_id: z.string().trim().min(1),
    po_date: z.string().optional(),
    expected_delivery_date: z.string().nullable().optional(),
    delivery_location: z.string().trim().max(160).optional(),
    gst_treatment: z.enum(['TAXABLE', 'EXEMPT']).optional(),
    discount_type: z.enum(['FIXED', 'PERCENT']).optional(),
    discount_value: nonNegNum.optional(),
    freight_charges: nonNegNum.optional(),
    insurance_charges: nonNegNum.optional(),
    other_charges_label: z.string().trim().max(100).optional(),
    other_charges_amount: nonNegNum.optional(),
    auto_round_off: z.boolean().optional(),
    items_embedded: z
      .array(
        z.object({
          material_id: z.string().trim().min(1),
          unit: z.string().trim().max(20).optional(),
          ordered_qty: posNum,
          unit: z.string().trim().min(1).max(20).optional(),
          unit_price: nonNegNum,
          discount_amount: nonNegNum.optional(),
          gst_rate: nonNegNum.max(100).optional(),
        })
      )
      .min(1),
  }),
};

export const updatePoSchema = {
  body: z.object({
    po_date: z.string().optional(),
    items_embedded: z
      .array(
        z.object({
          material_id: z.string().trim().min(1),
          ordered_qty: posNum,
          unit: z.string().trim().min(1).max(20).optional(),
          unit_price: nonNegNum,
          discount_amount: nonNegNum.optional(),
          gst_rate: nonNegNum.max(100).optional(),
        })
      )
      .min(1)
      .optional(),
  }).refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided for update.' }),
};

export const createGrnSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    po_id: z.string().trim().min(1),
    received_date: z.string().optional(),
    supplier_bill_number: z.string().trim().min(1).max(80),
    supplier_bill_date: z.string().min(1),
    bill_amount: nonNegNum,
    received_items_embedded: z
      .array(
        z.object({
          material_id: z.string().trim().min(1),
          received_qty: posNum,
          is_roll_based: z.boolean().optional(),
          location_id: z.string().trim().optional(),
          rolls: z
            .array(
              z.object({
                roll_number: z.string().trim().min(1),
                received_weight: posNum,
              })
            )
            .optional(),
        })
      )
      .min(1),
  }),
};

// QC
export const createQcSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    qc_type: z.enum(['INBOUND', 'OUTBOUND']),
    grn_id: z.string().trim().nullable().optional(),
    production_id: z.string().trim().nullable().optional(),
    inspected_qty: posNum,
    passed_qty: nonNegNum,
    rejected_qty: nonNegNum,
    remarks: z.string().trim().max(500).optional(),
  }),
};

// Production
export const createWorkOrderSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    sales_order_id: z.string().trim().nullable().optional(),
    work_order_date: z.string().optional(),
    target_completion_date: z.string().nullable().optional(),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
    production_notes: z.string().trim().max(1000).optional(),
    internal_remarks: z.string().trim().max(1000).optional(),
    is_draft: z.boolean().optional(),
    production_items_embedded: z
      .array(
        z.object({
          product_id: z.string().trim().min(1),
          planned_qty: posNum,
        })
      )
      .min(1),
  }),
};

export const moveToWipSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    sales_order_id: z.string().trim().min(1),
    product_id: z.string().trim().min(1),
    production_qty: posNum,
    start_date: z.string().min(1),
    expected_completion_date: z.string().min(1),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
    shift: z.enum(['MORNING', 'EVENING', 'NIGHT']).optional(),
    production_notes: z.string().trim().max(1000).optional(),
  }),
};

export const createMaterialIssueSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    work_order_id: z.string().trim().min(1),
    issue_date: z.string().optional(),
    materials_embedded: z
      .array(
        z.object({
          material_id: z.string().trim().min(1),
          location_id: z.string().trim().min(1),
          roll_id: z.string().trim().nullable().optional(),
          issued_qty: posNum,
        })
      )
      .min(1),
  }),
};

export const createProductionEntrySchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    work_order_id: z.string().trim().min(1),
    produced_qty: posNum,
    production_date: z.string().optional(),
  }),
};

export const sendToOutboundQcSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    work_order_id: z.string().trim().min(1),
    actual_produced_qty: posNum,
    production_rejected_qty: nonNegNum.optional(),
    qc_transfer_qty: posNum,
    production_date: z.string().optional(),
    qc_submission_date: z.string().optional(),
    production_notes: z.string().trim().max(1000).optional(),
    qc_remarks: z.string().trim().max(1000).optional(),
  }),
};

export const createPackagingSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    production_id: z.string().trim().min(1),
    location_id: z.string().trim().min(1),
    product_id: z.string().trim().optional(),
    packed_qty: posNum,
    packaging_type: z.string().trim().max(60).optional(),
    packaging_date: z.string().optional(),
  }),
};

// Sales Orders & Invoices
export const createSalesOrderSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    customer_id: z.string().trim().min(1),
    order_date: z.string().optional(),
    expected_delivery_date: z.string().nullable().optional(),
    items_embedded: z
      .array(
        z.object({
          product_id: z.string().trim().min(1),
          ordered_qty: posNum,
          unit: z.string().trim().min(1).max(20).optional(),
          unit_price: nonNegNum,
          discount_amount: nonNegNum.optional(),
          gst_rate: nonNegNum.max(100).optional(),
        })
      )
      .min(1),
  }),
};

export const updateSalesOrderSchema = {
  body: z.object({
    customer_id: z.string().trim().min(1).optional(),
    order_date: z.string().optional(),
    expected_delivery_date: z.string().nullable().optional(),
    items_embedded: z
      .array(
        z.object({
          product_id: z.string().trim().min(1),
          ordered_qty: posNum,
          unit: z.string().trim().min(1).max(20).optional(),
          unit_price: nonNegNum,
          discount_amount: nonNegNum.optional(),
          gst_rate: nonNegNum.max(100).optional(),
        })
      )
      .min(1)
      .optional(),
  }),
};

export const createSalesInvoiceSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    customer_id: z.string().trim().min(1),
    sales_order_id: z.string().trim().nullable().optional(),
    invoice_date: z.string().optional(),
    is_inter_state: z.boolean().optional(),
    post_immediately: z.boolean().optional(),
    items_embedded: z
      .array(
        z.object({
          product_id: z.string().trim().min(1),
          quantity: posNum,
          unit_price: nonNegNum,
          discount_amount: nonNegNum.optional(),
          gst_rate: nonNegNum.max(100).optional(),
        })
      )
      .min(1),
  }),
};

// Payments
export const createPaymentSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    payment_type: z.enum(['CUSTOMER_RECEIPT', 'SUPPLIER_PAYMENT']),
    customer_id: z.string().trim().nullable().optional(),
    supplier_id: z.string().trim().nullable().optional(),
    amount: posNum,
    payment_mode: z.enum(['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'CARD', 'OTHER']),
    payment_date: z.string().optional(),
    allocations_embedded: z
      .array(
        z.object({
          document_type: z.enum(['SALES_INVOICE', 'GRN']),
          document_id: z.string().trim().min(1),
          allocated_amount: posNum,
        })
      )
      .optional(),
  }),
};

// Returns
export const createReturnSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    return_type: z.enum(['SALES_RETURN', 'PURCHASE_RETURN']),
    source_id: z.string().trim().min(1),
    return_date: z.string().optional(),
    reason: z.string().trim().min(2).max(500),
    items_embedded: z
      .array(
        z.object({
          item_id: z.string().trim().min(1),
          roll_id: z.string().trim().nullable().optional(),
          location_id: z.string().trim().optional(),
          quantity: posNum,
          unit_price: nonNegNum.optional(),
          qc_passed: z.boolean().optional(),
        })
      )
      .min(1),
  }),
};

// Financial Adjustments
export const createFinancialAdjustmentSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    adjustment_type: z.string().trim().min(2).max(80),
    customer_id: z.string().trim().nullable().optional(),
    supplier_id: z.string().trim().nullable().optional(),
    reference_type: z.enum(['SALES_INVOICE', 'GRN', 'PO', 'RETURN', 'PAYMENT', 'GENERAL']).optional(),
    reference_id: z.string().trim().optional().nullable(),
    adjustment_date: z.string().optional(),
    taxable_amount: nonNegNum,
    CGST: nonNegNum.optional(),
    SGST: nonNegNum.optional(),
    IGST: nonNegNum.optional(),
    reason: z.string().trim().min(2).max(500),
  }),
};

// Dispatch & Delivery
export const createDispatchSchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    customer_id: z.string().trim().min(1),
    vehicle_number: z.string().trim().min(2).max(30),
    driver_name: z.string().trim().min(2).max(120),
    driver_phone: tenDigitPhone,
    dispatch_date: z.string().optional(),
    status: z.enum(['SCHEDULED', 'DISPATCHED']).optional(),
    invoice_references_embedded: z
      .array(z.object({ invoice_id: z.string().trim().min(1) }))
      .optional(),
  }),
};

export const createDeliverySchema = {
  body: z.object({
    branch_id: z.string().trim().min(1),
    dispatch_id: z.string().trim().min(1),
    delivery_date: z.string().optional(),
    delivery_address: z.string().trim().min(3).max(300),
    receiver_name: z.string().trim().min(2).max(120),
    receiver_phone: tenDigitPhone,
    delivery_status: z.enum(['PENDING', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'DELIVERED', 'FAILED']).optional(),
    delivered_qty: nonNegNum.nullable().optional(),
    remarks: z.string().trim().max(500).optional(),
  }),
};

export const updateDeliveryStatusSchema = {
  body: z.object({
    delivery_status: z.enum(['PENDING', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'DELIVERED', 'FAILED']),
    delivered_qty: nonNegNum.nullable().optional(),
    remarks: z.string().trim().max(500).optional(),
  }),
};
