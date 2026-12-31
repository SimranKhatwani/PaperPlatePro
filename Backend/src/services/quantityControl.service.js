/**
 * @file Centralized Quantity Control & Validation Service (Single Backend Authority)
 * Enforces strict end-to-end quantity synchronization across:
 *   PO -> GRN -> Inbound QC -> Raw Material Stock -> BOM ->
 *   Sales Order -> Work Order -> Material Issue -> Production Entry ->
 *   Outbound QC -> Packaging -> Finished Goods -> Sales Invoice -> Dispatch
 *
 * Preserves the approved 27-collection ERD (zero extra collections).
 */
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { Grn } from '../models/Grn.model.js';
import { WorkOrder } from '../models/WorkOrder.model.js';
import { MaterialIssue } from '../models/MaterialIssue.model.js';
import { ProductionEntry } from '../models/ProductionEntry.model.js';
import { QcInspection } from '../models/QcInspection.model.js';
import { Packaging } from '../models/Packaging.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { VehicleDispatch } from '../models/VehicleDispatch.model.js';
import { StockLedger } from '../models/StockLedger.model.js';
import { ApiError } from '../utils/ApiError.js';
import { round3, toNumber } from '../utils/pagination.js';

const EPS = 0.001;

/**
 * Throws a standardized HTTP 409 ApiError with structured details so the UI can
 * display exact Requested / Maximum Permitted / Reason feedback without silently clamping.
 */
export const assertQuantityLimit = ({
  stage,
  requested,
  maxPermitted,
  unit = 'units',
  reason,
  customMessage = null,
}) => {
  const req = round3(requested);
  const max = round3(Math.max(0, maxPermitted));

  if (!Number.isFinite(req) || req <= 0) {
    throw new ApiError(
      400,
      `Requested quantity must be greater than zero (${stage}).`,
      { stage, requested_qty: req, max_permitted_qty: max, unit, reason: 'Quantity must be positive.' },
      'INVALID_QUANTITY'
    );
  }

  if (req > max + EPS) {
    const unitSuffix = unit ? ` ${unit}` : '';
    const msg =
      customMessage ||
      `Requested quantity: ${req}${unitSuffix}. Maximum permitted quantity: ${max}${unitSuffix}. Reason: ${reason}`;
    throw new ApiError(
      409,
      msg,
      { stage, requested_qty: req, max_permitted_qty: max, unit, reason },
      'QUANTITY_LIMIT_EXCEEDED'
    );
  }
};

/**
 * BOM Material Requirement Formula:
 * Required = Planned Production Qty * BOM Qty Per Unit * (1 + Wastage % / 100)
 */
export const calculateBomRequiredQty = (plannedQty, qtyPerUnit, wastagePercent = 0) => {
  return round3(toNumber(plannedQty) * toNumber(qtyPerUnit) * (1 + toNumber(wastagePercent) / 100));
};

/** Builds an immutable BOM snapshot array for a Work Order from FinishedGood.BOM_embedded. */
export const buildBomSnapshotForItem = (productId, plannedQty, bomEmbedded = []) => {
  return (bomEmbedded || []).map((bomEntry) => {
    const qtyPerUnit = toNumber(bomEntry.quantity_per_unit);
    const wastagePct = toNumber(bomEntry.wastage_percent);
    const reqQty = calculateBomRequiredQty(plannedQty, qtyPerUnit, wastagePct);
    return {
      product_id: productId,
      material_id: bomEntry.material_id,
      material_name: bomEntry.material_name,
      quantity_per_unit: String(qtyPerUnit),
      unit: bomEntry.unit,
      wastage_percent: String(wastagePct),
      required_qty: String(reqQty),
    };
  });
};

/** Derives real available stock strictly from immutable StockLedger movements. */
export const getAvailableStock = async (
  tenantId,
  branchId,
  itemType,
  itemId,
  { locationId = null, session = null } = {}
) => {
  const match = {
    tenant_id: tenantId,
    branch_id: branchId,
    item_type: String(itemType).toUpperCase(),
    item_id: itemId,
  };
  if (locationId) match.location_id = locationId;

  const agg = StockLedger.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        total_in: { $sum: '$quantity_in' },
        total_out: { $sum: '$quantity_out' },
      },
    },
  ]);
  if (session) agg.session(session);
  const [row] = await agg;
  const totalIn = row ? toNumber(row.total_in) : 0;
  const totalOut = row ? toNumber(row.total_out) : 0;
  return round3(Math.max(0, totalIn - totalOut));
};

// ---------------- 1. PO -> GRN ----------------
export const validatePoReceiptQuantity = async (
  tenantId,
  po,
  materialId,
  receiveNow,
  { session = null } = {}
) => {
  const poLine = (po.items_embedded || []).find((i) => i.material_id === materialId);
  if (!poLine) {
    throw new ApiError(400, `Material '${materialId}' is not part of purchase order '${po.po_number}'.`);
  }

  // Recompute cumulative received from active GRNs inside the transaction to guard against stale poLine caches
  const grnQuery = Grn.find({
    tenant_id: tenantId,
    po_id: po.po_id,
    status: { $ne: 'CANCELLED' },
  }).lean();
  if (session) grnQuery.session(session);
  const activeGrns = await grnQuery;

  let receivedFromGrns = 0;
  for (const g of activeGrns) {
    for (const gi of g.received_items_embedded || []) {
      if (gi.material_id === materialId) {
        receivedFromGrns = round3(receivedFromGrns + toNumber(gi.received_qty));
      }
    }
  }

  const ordered = toNumber(poLine.ordered_qty);
  const cancelled = toNumber(poLine.cancelled_qty || 0);
  const previouslyReceived = Math.max(toNumber(poLine.received_qty), receivedFromGrns);
  const remaining = round3(Math.max(0, ordered - previouslyReceived - cancelled));

  assertQuantityLimit({
    stage: 'GRN_RECEIPT',
    requested: receiveNow,
    maxPermitted: remaining,
    unit: poLine.unit || 'units',
    reason: `Purchase Order '${po.po_number}' remaining quantity limit exceeded (Ordered: ${ordered}, Previously Received: ${previouslyReceived}).`,
  });

  return { poLine, ordered, previouslyReceived, remaining };
};

// ---------------- 4. Sales Order -> Work Order Allocation ----------------
export const validateSalesOrderAllocation = async (
  tenantId,
  salesOrder,
  productId,
  requestedQty,
  { session = null, includePendingWos = true } = {}
) => {
  const soLine = (salesOrder.items_embedded || []).find((l) => l.product_id === productId);
  if (!soLine) {
    throw new ApiError(400, `Product '${productId}' is not part of sales order '${salesOrder.order_number}'.`);
  }

  const statusFilter = includePendingWos
    ? { $ne: 'CANCELLED' }
    : { $in: ['WORK_IN_PROCESS', 'PACKAGING', 'COMPLETED'] };

  const woQuery = WorkOrder.find({
    tenant_id: tenantId,
    sales_order_id: salesOrder.sales_order_id,
    status: statusFilter,
  }).lean();
  if (session) woQuery.session(session);
  const existingWos = await woQuery;

  let alreadyAllocated = 0;
  for (const ew of existingWos) {
    for (const pItem of ew.production_items_embedded || []) {
      if (pItem.product_id === productId) {
        alreadyAllocated = round3(alreadyAllocated + toNumber(pItem.planned_qty));
      }
    }
  }

  const ordered = toNumber(soLine.ordered_qty);
  const cancelled = toNumber(soLine.cancelled_qty || 0);
  const remaining = round3(Math.max(0, ordered - alreadyAllocated - cancelled));
  const unit = soLine.unit || 'units';

  assertQuantityLimit({
    stage: 'SALES_ORDER_ALLOCATION',
    requested: requestedQty,
    maxPermitted: remaining,
    unit,
    reason: 'Sales Order quantity limit exceeded.',
    customMessage: `Production quantity cannot exceed the remaining Sales Order quantity of ${remaining} ${unit}. (Requested: ${round3(requestedQty)} ${unit}, Ordered: ${ordered}, Already Allocated: ${alreadyAllocated}).`,
  });

  return { soLine, ordered, alreadyAllocated, remaining };
};

// ---------------- 5. Work Order -> Material Issue (BOM + Stock) ----------------
export const validateMaterialIssueAgainstBom = async (
  tenantId,
  wo,
  materialId,
  requestedQty,
  { session = null } = {}
) => {
  const bomLines = (wo.BOM_snapshot_embedded || []).filter((b) => b.material_id === materialId);
  if (bomLines.length === 0) {
    // Allow only if WO has no BOM snapshot at all (legacy manual WOs)
    if (Array.isArray(wo.BOM_snapshot_embedded) && wo.BOM_snapshot_embedded.length > 0) {
      throw new ApiError(
        400,
        `Raw material '${materialId}' is not listed in Work Order '${wo.work_order_number}' BOM snapshot.`
      );
    }
    return { bomRequired: null, alreadyIssued: 0, remainingToIssue: null };
  }

  const bomRequired = round3(bomLines.reduce((s, b) => s + toNumber(b.required_qty), 0));
  const unit = bomLines[0]?.unit || 'KG';

  const issueQuery = MaterialIssue.find({
    tenant_id: tenantId,
    work_order_id: wo.work_order_id,
    status: { $ne: 'CANCELLED' },
  }).lean();
  if (session) issueQuery.session(session);
  const existingIssues = await issueQuery;

  let alreadyIssued = 0;
  for (const iss of existingIssues) {
    for (const mi of iss.materials_embedded || []) {
      if (mi.material_id === materialId) {
        alreadyIssued = round3(alreadyIssued + toNumber(mi.issued_qty));
      }
    }
  }

  const remainingToIssue = round3(Math.max(0, bomRequired - alreadyIssued));
  assertQuantityLimit({
    stage: 'MATERIAL_ISSUE_BOM',
    requested: requestedQty,
    maxPermitted: remainingToIssue,
    unit,
    reason: `BOM requirement limit exceeded for Work Order '${wo.work_order_number}' (Required: ${bomRequired} ${unit}, Already Issued: ${alreadyIssued} ${unit}).`,
  });

  return { bomRequired, alreadyIssued, remainingToIssue };
};

// ---------------- 6 & 7. Work Order -> Production Entry & Outbound QC ----------------
export const validateProductionAndQcQuantities = async (
  tenantId,
  wo,
  actualProducedQty,
  { prodRejectedQty = 0, qcTransferQty = null, session = null } = {}
) => {
  const entryQuery = ProductionEntry.find({
    tenant_id: tenantId,
    work_order_id: wo.work_order_id,
    status: { $ne: 'CANCELLED' },
  }).lean();
  if (session) entryQuery.session(session);
  const existingEntries = await entryQuery;

  const previouslyProduced = round3(
    existingEntries.reduce((s, p) => s + toNumber(p.produced_qty), 0)
  );
  const plannedTotal = toNumber(wo.planned_qty);
  const remainingProduction = round3(Math.max(0, plannedTotal - previouslyProduced));
  const unit = wo.production_items_embedded?.[0]?.unit || 'units';

  assertQuantityLimit({
    stage: 'PRODUCTION_ENTRY',
    requested: actualProducedQty,
    maxPermitted: remainingProduction,
    unit,
    reason: 'Work Order planned quantity exceeded.',
    customMessage: `Production quantity exceeds the remaining Work Order quantity. Maximum additional production allowed: ${remainingProduction} ${unit}. (Requested: ${round3(actualProducedQty)} ${unit}, Planned: ${plannedTotal}, Previously Produced: ${previouslyProduced}).`,
  });

  const rejected = round3(prodRejectedQty);
  if (rejected < 0 || rejected > round3(actualProducedQty) + EPS) {
    throw new ApiError(
      400,
      `Production rejected quantity (${rejected}) cannot exceed actual produced quantity (${round3(actualProducedQty)}).`
    );
  }

  const goodProduced = round3(Math.max(0, round3(actualProducedQty) - rejected));
  if (qcTransferQty !== null) {
    assertQuantityLimit({
      stage: 'OUTBOUND_QC_SUBMISSION',
      requested: qcTransferQty,
      maxPermitted: goodProduced,
      unit,
      reason: `QC transfer quantity exceeds available good produced quantity (Produced: ${round3(actualProducedQty)}, Rejected: ${rejected}).`,
    });
  }

  return { plannedTotal, previouslyProduced, remainingProduction, goodProduced };
};

// ---------------- 8 & 9. Outbound QC -> Packaging -> Finished Goods ----------------
export const validatePackagingQuantity = async (
  tenantId,
  productionId,
  packNow,
  { unit = 'units', session = null } = {}
) => {
  const qcQuery = QcInspection.find({
    tenant_id: tenantId,
    qc_type: 'OUTBOUND',
    production_id: productionId,
    status: 'APPROVED',
  }).lean();
  if (session) qcQuery.session(session);
  const approvedQcs = await qcQuery;
  const eligibleQty = round3(approvedQcs.reduce((s, q) => s + toNumber(q.passed_qty), 0));

  const pkgQuery = Packaging.find({
    tenant_id: tenantId,
    production_id: productionId,
    status: { $ne: 'CANCELLED' },
  }).lean();
  if (session) pkgQuery.session(session);
  const existingPacks = await pkgQuery;
  const alreadyPacked = round3(existingPacks.reduce((s, p) => s + toNumber(p.packed_qty), 0));
  const remainingToPack = round3(Math.max(0, eligibleQty - alreadyPacked));

  assertQuantityLimit({
    stage: 'PACKAGING',
    requested: packNow,
    maxPermitted: remainingToPack,
    unit,
    reason: `Packaging quantity exceeds eligible QC-passed quantity (QC Passed: ${eligibleQty}, Already Packed: ${alreadyPacked}).`,
  });

  return { eligibleQty, alreadyPacked, remainingToPack };
};

// ---------------- 10. Sales Order -> Sales Invoice ----------------
export const validateInvoiceAgainstSalesOrder = async (
  tenantId,
  salesOrder,
  requestedItems = [],
  { session = null } = {}
) => {
  const invQuery = SalesInvoice.find({
    tenant_id: tenantId,
    sales_order_id: salesOrder.sales_order_id,
    status: { $ne: 'CANCELLED' },
  }).lean();
  if (session) invQuery.session(session);
  const existingInvoices = await invQuery;

  const invoicedByProduct = {};
  for (const inv of existingInvoices) {
    for (const line of inv.items_embedded || []) {
      invoicedByProduct[line.product_id] = round3(
        (invoicedByProduct[line.product_id] || 0) + toNumber(line.quantity)
      );
    }
  }

  for (const reqItem of requestedItems) {
    const soLine = (salesOrder.items_embedded || []).find((l) => l.product_id === reqItem.product_id);
    if (!soLine) {
      throw new ApiError(
        400,
        `Product '${reqItem.product_id}' is not part of sales order '${salesOrder.order_number}'.`
      );
    }
    const ordered = toNumber(soLine.ordered_qty);
    const alreadyInvoiced = invoicedByProduct[reqItem.product_id] || 0;
    const remainingToInvoice = round3(Math.max(0, ordered - alreadyInvoiced));
    assertQuantityLimit({
      stage: 'SALES_INVOICE',
      requested: reqItem.quantity,
      maxPermitted: remainingToInvoice,
      unit: soLine.unit || 'units',
      reason: `Sales Order '${salesOrder.order_number}' remaining un-invoiced quantity exceeded (Ordered: ${ordered}, Already Invoiced: ${alreadyInvoiced}).`,
    });
  }
};

// ---------------- 10. Dispatch Duplicate Guard ----------------
export const assertInvoicesNotAlreadyDispatched = async (
  tenantId,
  invoiceIds = [],
  { session = null } = {}
) => {
  if (!Array.isArray(invoiceIds) || invoiceIds.length === 0) return;
  const q = VehicleDispatch.find({
    tenant_id: tenantId,
    status: { $ne: 'CANCELLED' },
    'invoice_references_embedded.invoice_id': { $in: invoiceIds },
  }).lean();
  if (session) q.session(session);
  const existing = await q;
  if (existing.length > 0) {
    const dupInvIds = existing.flatMap((d) =>
      (d.invoice_references_embedded || [])
        .map((r) => r.invoice_number || r.invoice_id)
        .filter(Boolean)
    );
    throw new ApiError(
      409,
      `Duplicate dispatch blocked: invoice (${dupInvIds.join(', ')}) already has an active dispatch (${existing[0].dispatch_number}).`,
      { stage: 'DISPATCH', reason: 'Invoice already dispatched.' },
      'DUPLICATE_DISPATCH'
    );
  }
};
