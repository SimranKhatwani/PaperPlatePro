/**
 * @file Production management service
 * Implements Work Orders (immutable BOM snapshot), Material Issues, Production Entries, and Packaging.
 */
import { WorkOrder } from '../models/WorkOrder.model.js';
import { MaterialIssue } from '../models/MaterialIssue.model.js';
import { ProductionEntry } from '../models/ProductionEntry.model.js';
import { Packaging } from '../models/Packaging.model.js';
import { QcInspection } from '../models/QcInspection.model.js';
import { FinishedGood } from '../models/FinishedGood.model.js';
import { RawMaterial } from '../models/RawMaterial.model.js';
import { Roll } from '../models/Roll.model.js';
import { SalesOrder } from '../models/SalesOrder.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { generateDocumentNumber } from '../utils/docNumber.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round3, toNumber } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
import { postStockLedgerEntry } from './inventory.service.js';
import { logAudit } from './auditLog.service.js';

// ---------------- Work Orders ----------------
export const createWorkOrderService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    let linkedSo = null;
    if (payload.sales_order_id) {
      linkedSo = await SalesOrder.findOne({
        tenant_id: tenantId,
        branch_id: branchId,
        sales_order_id: payload.sales_order_id,
      })
        .session(session)
        .lean();
      if (!linkedSo) throw new ApiError(404, 'Referenced sales order not found in this branch.');
      if (['DRAFT', 'CANCELLED', 'DELIVERED'].includes(linkedSo.status)) {
        throw new ApiError(
          409,
          `Work order cannot be created from a '${linkedSo.status}' sales order. Approve/confirm it first.`
        );
      }

      // Compute already-planned quantities across existing non-cancelled WOs to allow partial production without over-planning
      const existingWos = await WorkOrder.find({
        tenant_id: tenantId,
        sales_order_id: payload.sales_order_id,
        status: { $ne: 'CANCELLED' },
      })
        .session(session)
        .lean();
      const alreadyPlannedByProduct = {};
      for (const ew of existingWos) {
        for (const pItem of ew.production_items_embedded || []) {
          alreadyPlannedByProduct[pItem.product_id] = round3(
            (alreadyPlannedByProduct[pItem.product_id] || 0) + toNumber(pItem.planned_qty)
          );
        }
      }

      for (const reqItem of payload.production_items_embedded) {
        const soLine = (linkedSo.items_embedded || []).find((l) => l.product_id === reqItem.product_id);
        if (!soLine) {
          throw new ApiError(400, `Product '${reqItem.product_id}' is not part of sales order '${linkedSo.order_number}'.`);
        }
        const ordered = toNumber(soLine.ordered_qty);
        const alreadyPlanned = alreadyPlannedByProduct[reqItem.product_id] || 0;
        const pending = round3(Math.max(0, ordered - alreadyPlanned));
        const plannedNow = round3(reqItem.planned_qty);
        if (plannedNow > pending + 0.001) {
          throw new ApiError(
            409,
            `Planned quantity (${plannedNow}) exceeds pending quantity (${pending}) for '${soLine.product_name || reqItem.product_id}'.`
          );
        }
      }
    }

    const productionItems = [];
    const bomSnapshot = [];
    let totalPlanned = 0;

    for (const item of payload.production_items_embedded) {
      const fg = await FinishedGood.findOne({ tenant_id: tenantId, product_id: item.product_id })
        .session(session)
        .lean();
      if (!fg) throw new ApiError(404, `Finished good '${item.product_id}' not found.`);

      const plannedQty = round3(item.planned_qty);
      totalPlanned = round3(totalPlanned + plannedQty);

      productionItems.push({
        product_id: fg.product_id,
        product_name: fg.product_name,
        unit: fg.unit,
        planned_qty: String(plannedQty),
        produced_qty: '0',
        packed_qty: '0',
      });

      // Snapshot the BOM at creation time; future BOM edits never mutate this work order.
      for (const bomEntry of fg.BOM_embedded || []) {
        const qtyPerUnit = toNumber(bomEntry.quantity_per_unit);
        const wastagePct = toNumber(bomEntry.wastage_percent);
        const reqQty = round3(plannedQty * qtyPerUnit * (1 + wastagePct / 100));
        bomSnapshot.push({
          product_id: fg.product_id,
          material_id: bomEntry.material_id,
          material_name: bomEntry.material_name,
          quantity_per_unit: String(qtyPerUnit),
          unit: bomEntry.unit,
          wastage_percent: String(wastagePct),
          required_qty: String(reqQty),
        });
      }
    }

    const woNumber = await generateDocumentNumber(WorkOrder, {
      tenantId,
      field: 'work_order_number',
      prefix: 'WO',
      session,
    });

    const [wo] = await WorkOrder.create(
      [
        {
          work_order_id: generateId('WO'),
          tenant_id: tenantId,
          branch_id: branchId,
          sales_order_id: payload.sales_order_id || null,
          work_order_number: woNumber,
          work_order_date: payload.work_order_date ? new Date(payload.work_order_date) : new Date(),
          target_completion_date: payload.target_completion_date ? new Date(payload.target_completion_date) : null,
          priority: payload.priority || 'NORMAL',
          production_notes: payload.production_notes ? payload.production_notes.trim() : '',
          internal_remarks: payload.internal_remarks ? payload.internal_remarks.trim() : '',
          is_draft: Boolean(payload.is_draft),
          production_items_embedded: productionItems,
          BOM_snapshot_embedded: bomSnapshot,
          planned_qty: String(totalPlanned),
          status: 'PENDING',
        },
      ],
      sessionOpt(session)
    );

    if (payload.sales_order_id && !payload.is_draft) {
      await SalesOrder.updateOne(
        {
          tenant_id: tenantId,
          sales_order_id: payload.sales_order_id,
          status: { $in: ['DRAFT', 'CONFIRMED'] },
        },
        { $set: { status: 'IN_PRODUCTION' } },
        sessionOpt(session)
      );
    }

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'WORK_ORDER', recordId: wo.work_order_id, session });
    return wo.toJSON();
  });
};

export const moveToWipService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const startDate = new Date(payload.start_date);
    const completionDate = new Date(payload.expected_completion_date);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(completionDate.getTime())) {
      throw new ApiError(400, 'Valid start date and expected completion date are required.');
    }
    if (completionDate < startDate) {
      throw new ApiError(400, 'Expected completion date cannot be earlier than production start date.');
    }

    const so = await SalesOrder.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      sales_order_id: payload.sales_order_id,
    }).session(session);
    if (!so) throw new ApiError(404, 'Sales order not found in this branch.');
    if (!['CONFIRMED', 'IN_PRODUCTION'].includes(so.status)) {
      throw new ApiError(409, `Only CONFIRMED or IN_PRODUCTION sales orders can be moved to WIP (current: ${so.status}).`);
    }

    const soLineIdx = (so.items_embedded || []).findIndex((i) => i.product_id === payload.product_id);
    if (soLineIdx < 0) {
      throw new ApiError(400, `Product '${payload.product_id}' is not part of sales order '${so.order_number}'.`);
    }
    const soLine = so.items_embedded[soLineIdx];
    const orderedQty = toNumber(soLine.ordered_qty);

    // Sum already-allocated quantities from non-cancelled WIP/active WOs (safe against over-allocation)
    const activeWos = await WorkOrder.find({
      tenant_id: tenantId,
      sales_order_id: so.sales_order_id,
      status: { $in: ['WORK_IN_PROCESS', 'PACKAGING', 'COMPLETED'] },
    })
      .session(session)
      .lean();

    let alreadyAllocated = 0;
    for (const ew of activeWos) {
      for (const pi of ew.production_items_embedded || []) {
        if (pi.product_id === payload.product_id) {
          alreadyAllocated = round3(alreadyAllocated + toNumber(pi.planned_qty));
        }
      }
    }

    const remainingQty = round3(Math.max(0, orderedQty - alreadyAllocated));
    const prodQtyNow = round3(payload.production_qty);
    if (prodQtyNow <= 0) {
      throw new ApiError(400, 'Production quantity must be greater than zero.');
    }
    if (prodQtyNow > remainingQty + 0.001) {
      throw new ApiError(
        409,
        `Production quantity (${prodQtyNow}) exceeds remaining quantity (${remainingQty}) for '${soLine.product_name || payload.product_id}'.`
      );
    }

    const fg = await FinishedGood.findOne({ tenant_id: tenantId, product_id: payload.product_id })
      .session(session)
      .lean();
    if (!fg) throw new ApiError(404, `Finished good '${payload.product_id}' not found.`);

    const bomSnapshot = [];
    for (const bomEntry of fg.BOM_embedded || []) {
      const qtyPerUnit = toNumber(bomEntry.quantity_per_unit);
      const wastagePct = toNumber(bomEntry.wastage_percent);
      const reqQty = round3(prodQtyNow * qtyPerUnit * (1 + wastagePct / 100));
      bomSnapshot.push({
        product_id: fg.product_id,
        material_id: bomEntry.material_id,
        material_name: bomEntry.material_name,
        quantity_per_unit: String(qtyPerUnit),
        unit: bomEntry.unit,
        wastage_percent: String(wastagePct),
        required_qty: String(reqQty),
      });
    }

    const woNumber = await generateDocumentNumber(WorkOrder, {
      tenantId,
      field: 'work_order_number',
      prefix: 'WO',
      session,
    });

    // IMPORTANT: Do NOT deduct raw material stock here (happens only on Material Issue).
    const [wo] = await WorkOrder.create(
      [
        {
          work_order_id: generateId('WO'),
          tenant_id: tenantId,
          branch_id: branchId,
          sales_order_id: so.sales_order_id,
          work_order_number: woNumber,
          work_order_date: startDate,
          target_completion_date: completionDate,
          priority: payload.priority || 'NORMAL',
          production_shift: payload.shift || 'MORNING',
          production_notes: payload.production_notes ? payload.production_notes.trim() : '',
          is_draft: false,
          production_items_embedded: [
            {
              product_id: fg.product_id,
              product_name: fg.product_name,
              unit: fg.unit,
              planned_qty: String(prodQtyNow),
              produced_qty: '0',
              packed_qty: '0',
            },
          ],
          BOM_snapshot_embedded: bomSnapshot,
          planned_qty: String(prodQtyNow),
          status: 'WORK_IN_PROCESS',
        },
      ],
      sessionOpt(session)
    );

    // Update Sales Order allocated quantity & move status to IN_PRODUCTION
    so.items_embedded[soLineIdx].processed_qty = String(round3(alreadyAllocated + prodQtyNow));
    so.status = 'IN_PRODUCTION';
    so.markModified('items_embedded');
    await so.save(sessionOpt(session));

    await logAudit({
      tenantId,
      userId: actorUserId,
      action: 'MOVE_TO_WIP',
      module: 'WORK_ORDER',
      recordId: wo.work_order_id,
      session,
    });

    return {
      work_order: wo.toJSON(),
      remaining_qty: round3(Math.max(0, remainingQty - prodQtyNow)),
      sales_order_status: so.status,
    };
  });
};

export const listWorkOrdersService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.sales_order_id) filter.sales_order_id = String(query.sales_order_id).trim();

  const [items, total] = await Promise.all([
    WorkOrder.find(filter).sort(sort).skip(skip).limit(limit),
    WorkOrder.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

export const getWorkOrderByIdService = async (tenantId, workOrderId, authContext = null) => {
  const wo = await WorkOrder.findOne({ tenant_id: tenantId, work_order_id: workOrderId });
  if (!wo) throw new ApiError(404, 'Work order not found.');
  if (authContext) assertBranchAccess(authContext, wo.branch_id, 'work order');

  const [issues, productions] = await Promise.all([
    MaterialIssue.find({ tenant_id: tenantId, work_order_id: workOrderId }).sort({ issue_date: -1 }),
    ProductionEntry.find({ tenant_id: tenantId, work_order_id: workOrderId }).sort({ production_date: -1 }),
  ]);

  return {
    work_order: wo.toJSON(),
    material_issues: issues.map((d) => d.toJSON()),
    production_entries: productions.map((d) => d.toJSON()),
  };
};

// ---------------- Material Issue ----------------
export const createMaterialIssueService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const wo = await WorkOrder.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      work_order_id: payload.work_order_id,
    }).session(session);

    if (!wo) throw new ApiError(404, 'Work order not found in this branch.');
    if (['COMPLETED', 'CANCELLED'].includes(wo.status)) {
      throw new ApiError(409, `Cannot issue materials to work order in '${wo.status}' status.`);
    }

    const issueId = generateId('ISS');
    const embeddedMaterials = [];
    const ledgerEntries = [];

    for (const item of payload.materials_embedded) {
      const mat = await RawMaterial.findOne({ tenant_id: tenantId, material_id: item.material_id })
        .session(session)
        .lean();
      if (!mat) throw new ApiError(404, `Raw material '${item.material_id}' not found.`);

      const qty = round3(item.issued_qty);
      if (qty <= 0) throw new ApiError(400, 'issued_qty must be positive.');

      if (item.roll_id) {
        const roll = await Roll.findOne({
          tenant_id: tenantId,
          branch_id: branchId,
          roll_id: item.roll_id,
          material_id: item.material_id,
        }).session(session);
        if (!roll) throw new ApiError(404, `Roll '${item.roll_id}' not found for material '${item.material_id}'.`);
        if (!['AVAILABLE', 'PARTIALLY_CONSUMED'].includes(roll.status)) {
          throw new ApiError(409, `Roll '${roll.roll_number}' is not available for consumption (status: ${roll.status}).`);
        }

        const remaining = toNumber(roll.remaining_weight);
        if (qty > remaining) {
          throw new ApiError(
            409,
            `Requested quantity (${qty}) exceeds remaining roll weight (${remaining}) on roll '${roll.roll_number}'.`
          );
        }

        const newConsumed = round3(toNumber(roll.consumed_weight) + qty);
        const newRemaining = round3(remaining - qty);
        roll.consumed_weight = String(newConsumed);
        roll.remaining_weight = String(newRemaining);
        roll.status = newRemaining <= 0 ? 'CONSUMED' : 'PARTIALLY_CONSUMED';
        await roll.save(sessionOpt(session));
      }

      ledgerEntries.push(
        await postStockLedgerEntry({
          tenantId,
          branchId,
          locationId: item.location_id,
          itemType: 'RAW_MATERIAL',
          itemId: item.material_id,
          rollId: item.roll_id || null,
          transactionType: 'PRODUCTION_CONSUMPTION',
          sourceType: 'MATERIAL_ISSUE',
          sourceId: issueId,
          quantityOut: qty,
          createdBy: actorUserId,
          session,
        })
      );

      embeddedMaterials.push({
        material_id: mat.material_id,
        material_name: mat.material_name,
        roll_id: item.roll_id || null,
        location_id: item.location_id,
        issued_qty: String(qty),
        unit: mat.unit,
      });
    }

    const [issue] = await MaterialIssue.create(
      [
        {
          issue_id: issueId,
          tenant_id: tenantId,
          branch_id: branchId,
          work_order_id: wo.work_order_id,
          materials_embedded: embeddedMaterials,
          issue_date: payload.issue_date ? new Date(payload.issue_date) : new Date(),
          status: 'ISSUED',
        },
      ],
      sessionOpt(session)
    );

    if (wo.status === 'PENDING') {
      wo.status = 'WORK_IN_PROCESS';
      await wo.save(sessionOpt(session));
    }

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'MATERIAL_ISSUE', recordId: issueId, session });
    return { material_issue: issue.toJSON(), stock_ledger_entries: ledgerEntries };
  });
};

// ---------------- Production Entry ----------------
export const createProductionEntryService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const wo = await WorkOrder.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      work_order_id: payload.work_order_id,
    }).session(session);
    if (!wo) throw new ApiError(404, 'Work order not found in this branch.');
    if (['COMPLETED', 'CANCELLED'].includes(wo.status)) {
      throw new ApiError(409, `Cannot record production for work order in '${wo.status}' status.`);
    }

    const producedNow = round3(payload.produced_qty);
    if (producedNow <= 0) throw new ApiError(400, 'produced_qty must be positive.');

    const existingEntries = await ProductionEntry.find({
      tenant_id: tenantId,
      work_order_id: wo.work_order_id,
      status: { $ne: 'CANCELLED' },
    })
      .session(session)
      .lean();
    const totalProduced = round3(existingEntries.reduce((s, p) => s + toNumber(p.produced_qty), 0));
    const plannedTotal = toNumber(wo.planned_qty);

    if (totalProduced + producedNow > plannedTotal + 0.001) {
      throw new ApiError(
        409,
        `Produced quantity exceeds authorized work order quantity (remaining: ${round3(plannedTotal - totalProduced)}).`
      );
    }

    const [entry] = await ProductionEntry.create(
      [
        {
          production_id: generateId('PRD'),
          tenant_id: tenantId,
          branch_id: branchId,
          work_order_id: wo.work_order_id,
          produced_qty: String(producedNow),
          production_date: payload.production_date ? new Date(payload.production_date) : new Date(),
          status: 'PENDING_QC', // Triggers outbound QC
        },
      ],
      sessionOpt(session)
    );

    if (wo.production_items_embedded.length > 0) {
      const firstItem = wo.production_items_embedded[0];
      firstItem.produced_qty = String(round3(toNumber(firstItem.produced_qty) + producedNow));
    }
    wo.status = 'WORK_IN_PROCESS';
    await wo.save(sessionOpt(session));

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'PRODUCTION_ENTRY', recordId: entry.production_id, session });
    return entry.toJSON();
  });
};

export const sendToOutboundQcService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const wo = await WorkOrder.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      work_order_id: payload.work_order_id,
    }).session(session);
    if (!wo) throw new ApiError(404, 'Work order not found in this branch.');
    if (['COMPLETED', 'CANCELLED'].includes(wo.status)) {
      throw new ApiError(409, `Cannot send to Outbound QC for work order in '${wo.status}' status.`);
    }

    const actualProduced = round3(payload.actual_produced_qty);
    const prodRejected = round3(payload.production_rejected_qty ?? 0);
    const qcTransferQty = round3(payload.qc_transfer_qty);

    if (actualProduced <= 0) {
      throw new ApiError(400, 'Actual produced quantity must be greater than zero.');
    }
    if (prodRejected < 0 || prodRejected > actualProduced + 0.001) {
      throw new ApiError(400, `Production rejected quantity (${prodRejected}) cannot exceed actual produced quantity (${actualProduced}).`);
    }
    const goodProduced = round3(Math.max(0, actualProduced - prodRejected));
    if (qcTransferQty <= 0) {
      throw new ApiError(400, 'Quantity sending to QC must be greater than zero.');
    }
    if (qcTransferQty > goodProduced + 0.001) {
      throw new ApiError(
        409,
        `QC transfer quantity (${qcTransferQty}) exceeds available good produced quantity (${goodProduced}).`
      );
    }

    const existingEntries = await ProductionEntry.find({
      tenant_id: tenantId,
      work_order_id: wo.work_order_id,
      status: { $ne: 'CANCELLED' },
    })
      .session(session)
      .lean();
    const totalProducedBefore = round3(existingEntries.reduce((s, p) => s + toNumber(p.produced_qty), 0));
    const plannedTotal = toNumber(wo.planned_qty);
    const remainingBefore = round3(Math.max(0, plannedTotal - totalProducedBefore));

    if (actualProduced > remainingBefore + 0.001) {
      throw new ApiError(
        409,
        `Actual produced quantity (${actualProduced}) exceeds remaining Work Order quantity (${remainingBefore}).`
      );
    }

    const productionId = generateId('PRD');
    const [entry] = await ProductionEntry.create(
      [
        {
          production_id: productionId,
          tenant_id: tenantId,
          branch_id: branchId,
          work_order_id: wo.work_order_id,
          produced_qty: String(actualProduced),
          rejected_qty: String(prodRejected),
          sent_to_qc_qty: String(qcTransferQty),
          notes: payload.production_notes ? payload.production_notes.trim() : '',
          production_date: payload.production_date ? new Date(payload.production_date) : new Date(),
          status: 'PENDING_QC',
        },
      ],
      sessionOpt(session)
    );

    const [qc] = await QcInspection.create(
      [
        {
          qc_id: generateId('QC'),
          tenant_id: tenantId,
          branch_id: branchId,
          qc_type: 'OUTBOUND',
          work_order_id: wo.work_order_id,
          production_id: productionId,
          inspection_date: payload.qc_submission_date ? new Date(payload.qc_submission_date) : new Date(),
          inspected_qty: String(qcTransferQty),
          passed_qty: String(qcTransferQty),
          rejected_qty: '0',
          remarks: payload.qc_remarks ? payload.qc_remarks.trim() : '',
          status: 'PENDING',
        },
      ],
      sessionOpt(session)
    );

    // Update Work Order produced_qty progress (keep remaining in WIP)
    const newTotalProduced = round3(totalProducedBefore + actualProduced);
    if (Array.isArray(wo.production_items_embedded) && wo.production_items_embedded.length > 0) {
      wo.production_items_embedded[0].produced_qty = String(
        round3(toNumber(wo.production_items_embedded[0].produced_qty) + actualProduced)
      );
      wo.markModified('production_items_embedded');
    }
    if (wo.status === 'PENDING') wo.status = 'WORK_IN_PROCESS';
    await wo.save(sessionOpt(session));

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'PRODUCTION_ENTRY', recordId: productionId, session });
    await logAudit({ tenantId, userId: actorUserId, action: 'SEND_TO_OUTBOUND_QC', module: 'QC_INSPECTION', recordId: qc.qc_id, session });

    return {
      production_entry: entry.toJSON(),
      qc_inspection: qc.toJSON(),
      remaining_production_qty: round3(Math.max(0, plannedTotal - newTotalProduced)),
    };
  });
};

export const listProductionEntriesService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-production_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.work_order_id) filter.work_order_id = String(query.work_order_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [items, total] = await Promise.all([
    ProductionEntry.find(filter).sort(sort).skip(skip).limit(limit),
    ProductionEntry.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

// ---------------- Packaging ----------------
export const createPackagingService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const prod = await ProductionEntry.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      production_id: payload.production_id,
    }).session(session);
    if (!prod) throw new ApiError(404, 'Production entry not found in this branch.');
    if (!['QC_APPROVED', 'PARTIALLY_QC_APPROVED', 'PACKED'].includes(prod.status)) {
      throw new ApiError(409, `Only QC-approved production entries can be packed (current status: ${prod.status}).`);
    }

    const approvedQcs = await QcInspection.find({
      tenant_id: tenantId,
      qc_type: 'OUTBOUND',
      production_id: prod.production_id,
      status: 'APPROVED',
    })
      .session(session)
      .lean();
    const eligibleQty = round3(approvedQcs.reduce((s, q) => s + toNumber(q.passed_qty), 0));

    const existingPacks = await Packaging.find({
      tenant_id: tenantId,
      production_id: prod.production_id,
      status: { $ne: 'CANCELLED' },
    })
      .session(session)
      .lean();
    const alreadyPacked = round3(existingPacks.reduce((s, p) => s + toNumber(p.packed_qty), 0));
    const packNow = round3(payload.packed_qty);

    if (packNow <= 0) throw new ApiError(400, 'packed_qty must be positive.');
    if (alreadyPacked + packNow > eligibleQty + 0.001) {
      throw new ApiError(
        409,
        `Packed quantity (${packNow}) exceeds eligible QC-passed quantity (remaining to pack: ${round3(eligibleQty - alreadyPacked)}).`
      );
    }

    const wo = await WorkOrder.findOne({ tenant_id: tenantId, work_order_id: prod.work_order_id }).session(session);
    if (!wo || wo.production_items_embedded.length === 0) {
      throw new ApiError(404, 'Associated work order or production item not found.');
    }

    const productId = payload.product_id || wo.production_items_embedded[0].product_id;
    const packagingId = generateId('PKG');

    const [pkg] = await Packaging.create(
      [
        {
          packaging_id: packagingId,
          tenant_id: tenantId,
          branch_id: branchId,
          production_id: prod.production_id,
          location_id: payload.location_id,
          packed_qty: String(packNow),
          packaging_type: (payload.packaging_type || 'CARTON').trim().toUpperCase(),
          packaging_date: payload.packaging_date ? new Date(payload.packaging_date) : new Date(),
          status: 'PACKED',
        },
      ],
      sessionOpt(session)
    );

    const ledgerEntry = await postStockLedgerEntry({
      tenantId,
      branchId,
      locationId: payload.location_id,
      itemType: 'FINISHED_GOOD',
      itemId: productId,
      transactionType: 'PRODUCTION_OUTPUT',
      sourceType: 'PACKAGING',
      sourceId: packagingId,
      quantityIn: packNow,
      createdBy: actorUserId,
      session,
    });

    const woItem = wo.production_items_embedded.find((i) => i.product_id === productId) || wo.production_items_embedded[0];
    woItem.packed_qty = String(round3(toNumber(woItem.packed_qty) + packNow));

    const totalPacked = round3(wo.production_items_embedded.reduce((s, i) => s + toNumber(i.packed_qty), 0));
    wo.status = totalPacked >= toNumber(wo.planned_qty) - 0.001 ? 'COMPLETED' : 'PACKAGING';
    await wo.save(sessionOpt(session));

    if (alreadyPacked + packNow >= eligibleQty - 0.001) {
      prod.status = 'PACKED';
      await prod.save(sessionOpt(session));
    }

    if (wo.sales_order_id && (wo.status === 'COMPLETED' || (totalPacked > 0 && wo.status === 'PACKAGING'))) {
      await SalesOrder.updateOne(
        {
          tenant_id: tenantId,
          sales_order_id: wo.sales_order_id,
          status: { $in: ['CONFIRMED', 'IN_PRODUCTION'] },
        },
        { $set: { status: 'FINISHED' } },
        sessionOpt(session)
      );
    }

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'PACKAGING', recordId: packagingId, session });
    return { packaging: pkg.toJSON(), stock_ledger_entry: ledgerEntry, work_order_status: wo.status };
  });
};

export const listPackagingService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-packaging_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.production_id) filter.production_id = String(query.production_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [items, total] = await Promise.all([
    Packaging.find(filter).sort(sort).skip(skip).limit(limit),
    Packaging.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};
