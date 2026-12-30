/**
 * @file Quality Control service (INBOUND & OUTBOUND inspections)
 * Enforces single source reference, eligible qty checks, duplicate posting prevention, and ledger posting.
 */
import { QcInspection } from '../models/QcInspection.model.js';
import { Grn } from '../models/Grn.model.js';
import { Roll } from '../models/Roll.model.js';
import { ProductionEntry } from '../models/ProductionEntry.model.js';
import { WorkOrder } from '../models/WorkOrder.model.js';
import { StockLedger } from '../models/StockLedger.model.js';
import { StockLocation } from '../models/StockLocation.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination, round3, toNumber } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
import { postStockLedgerEntry } from './inventory.service.js';
import { logAudit } from './auditLog.service.js';

const resolveDefaultLocation = async (tenantId, branchId, preferredTypes, session) => {
  const loc = await StockLocation.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
    location_type: { $in: preferredTypes },
    is_active: true,
  })
    .session(session)
    .lean();
  if (loc) return loc.location_id;

  const fallback = await StockLocation.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
    is_active: true,
  })
    .session(session)
    .lean();
  return fallback ? fallback.location_id : null;
};

export const createQcInspectionService = async (tenantId, branchId, payload, actorUserId) => {
  const qcType = payload.qc_type.toUpperCase();
  const hasGrn = Boolean(payload.grn_id);
  const hasProd = Boolean(payload.production_id);

  if (qcType === 'INBOUND' && (!hasGrn || hasProd)) {
    throw new ApiError(400, 'INBOUND QC must reference grn_id only (not production_id).');
  }
  if (qcType === 'OUTBOUND' && (!hasProd || hasGrn)) {
    throw new ApiError(400, 'OUTBOUND QC must reference production_id only (not grn_id).');
  }

  const inspectedQty = round3(payload.inspected_qty);
  const passedQty = round3(payload.passed_qty);
  const rejectedQty = round3(payload.rejected_qty);

  if (Math.abs(passedQty + rejectedQty - inspectedQty) > 0.001) {
    throw new ApiError(400, 'passed_qty + rejected_qty must equal inspected_qty.');
  }

  return withTransaction(async (session) => {
    if (qcType === 'INBOUND') {
      const grn = await Grn.findOne({ tenant_id: tenantId, branch_id: branchId, grn_id: payload.grn_id }).session(session);
      if (!grn) throw new ApiError(404, 'GRN not found in this branch.');
      if (grn.status === 'CANCELLED') throw new ApiError(409, 'Cannot inspect a cancelled GRN.');

      const totalReceived = round3(
        grn.received_items_embedded.reduce((s, i) => s + toNumber(i.received_qty), 0)
      );
      const existingInspections = await QcInspection.find({
        tenant_id: tenantId,
        qc_type: 'INBOUND',
        grn_id: grn.grn_id,
        status: { $ne: 'CANCELLED' },
      })
        .session(session)
        .lean();
      const alreadyInspected = round3(
        existingInspections.reduce((s, q) => s + toNumber(q.inspected_qty), 0)
      );

      if (alreadyInspected + inspectedQty > totalReceived + 0.001) {
        throw new ApiError(
          409,
          `Inspected quantity exceeds eligible GRN received quantity (eligible remaining: ${round3(totalReceived - alreadyInspected)}).`
        );
      }
    } else {
      const prod = await ProductionEntry.findOne({
        tenant_id: tenantId,
        branch_id: branchId,
        production_id: payload.production_id,
      }).session(session);
      if (!prod) throw new ApiError(404, 'Production entry not found in this branch.');
      if (prod.status === 'CANCELLED') throw new ApiError(409, 'Cannot inspect a cancelled production entry.');

      const totalProduced = toNumber(prod.produced_qty);
      const existingInspections = await QcInspection.find({
        tenant_id: tenantId,
        qc_type: 'OUTBOUND',
        production_id: prod.production_id,
        status: { $ne: 'CANCELLED' },
      })
        .session(session)
        .lean();
      const alreadyInspected = round3(
        existingInspections.reduce((s, q) => s + toNumber(q.inspected_qty), 0)
      );

      if (alreadyInspected + inspectedQty > totalProduced + 0.001) {
        throw new ApiError(
          409,
          `Inspected quantity exceeds eligible produced quantity (eligible remaining: ${round3(totalProduced - alreadyInspected)}).`
        );
      }
    }

    const [qc] = await QcInspection.create(
      [
        {
          qc_id: generateId('QC'),
          tenant_id: tenantId,
          branch_id: branchId,
          qc_type: qcType,
          grn_id: qcType === 'INBOUND' ? payload.grn_id : null,
          production_id: qcType === 'OUTBOUND' ? payload.production_id : null,
          inspected_qty: String(inspectedQty),
          passed_qty: String(passedQty),
          rejected_qty: String(rejectedQty),
          remarks: payload.remarks ? payload.remarks.trim() : '',
          status: 'PENDING',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'QC_INSPECTION', recordId: qc.qc_id, session });
    return qc.toJSON();
  });
};

export const approveQcInspectionService = async (tenantId, qcId, payload = {}, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const qc = await QcInspection.findOne({ tenant_id: tenantId, qc_id: qcId }).session(session);
    if (!qc) throw new ApiError(404, 'QC inspection not found.');
    if (authContext) assertBranchAccess(authContext, qc.branch_id, 'QC inspection');
    if (qc.status !== 'PENDING') {
      throw new ApiError(409, `QC inspection already finalized with status '${qc.status}'.`);
    }

    // Prevent duplicate stock posting
    const existingLedger = await StockLedger.findOne({
      tenant_id: tenantId,
      source_type: 'QC_INSPECTION',
      source_id: qc.qc_id,
    })
      .session(session)
      .lean();
    if (existingLedger) {
      throw new ApiError(409, 'Stock movements have already been posted for this QC inspection.');
    }

    const originalInspected = toNumber(qc.inspected_qty);
    const inspectedQty =
      payload.inspected_qty !== undefined && payload.inspected_qty !== ''
        ? round3(Number(payload.inspected_qty))
        : originalInspected;
    if (inspectedQty <= 0 || inspectedQty > originalInspected + 0.001) {
      throw new ApiError(400, `Inspected quantity (${inspectedQty}) must be between 0 and ${originalInspected}.`);
    }

    const passedQty =
      payload.passed_qty !== undefined && payload.passed_qty !== ''
        ? round3(Number(payload.passed_qty))
        : toNumber(qc.passed_qty);
    const rejectedQty =
      payload.rejected_qty !== undefined && payload.rejected_qty !== ''
        ? round3(Number(payload.rejected_qty))
        : toNumber(qc.rejected_qty);

    if (passedQty < 0 || rejectedQty < 0) {
      throw new ApiError(400, 'Passed and rejected quantities cannot be negative.');
    }
    if (passedQty + rejectedQty > inspectedQty + 0.001) {
      throw new ApiError(
        400,
        `Passed (${passedQty}) + Rejected (${rejectedQty}) cannot exceed Inspected quantity (${inspectedQty}).`
      );
    }

    qc.inspected_qty = String(inspectedQty);
    qc.passed_qty = String(passedQty);
    qc.rejected_qty = String(rejectedQty);
    if (payload.remarks !== undefined) {
      qc.remarks = String(payload.remarks || '').trim();
    }

    const postedLedgers = [];

    if (qc.qc_type === 'INBOUND') {
      const grn = await Grn.findOne({ tenant_id: tenantId, grn_id: qc.grn_id }).session(session);
      if (!grn) throw new ApiError(404, 'Referenced GRN not found.');

      const defaultPassLoc =
        payload.location_id ||
        (await resolveDefaultLocation(tenantId, qc.branch_id, ['RAW_MATERIAL_STORE'], session));
      if (!defaultPassLoc && passedQty > 0) {
        throw new ApiError(400, 'An active RAW_MATERIAL_STORE stock location is required to post passed inbound QC stock.');
      }

      // Allocate passed qty across GRN items sequentially if multiple items exist
      let remainingPass = passedQty;
      let remainingReject = rejectedQty;

      for (const item of grn.received_items_embedded) {
        const itemQty = toNumber(item.received_qty);
        const itemPass = round3(Math.min(itemQty, remainingPass));
        const itemReject = round3(Math.min(itemQty - itemPass, remainingReject));
        remainingPass = round3(remainingPass - itemPass);
        remainingReject = round3(remainingReject - itemReject);

        const targetLoc = item.location_id || defaultPassLoc;

        if (itemPass > 0 && targetLoc) {
          if (item.is_roll_based) {
            const rolls = await Roll.find({
              tenant_id: tenantId,
              grn_id: grn.grn_id,
              material_id: item.material_id,
              status: 'PENDING_QC',
            }).session(session);

            for (const roll of rolls) {
              roll.status = 'AVAILABLE';
              await roll.save(sessionOpt(session));
              postedLedgers.push(
                await postStockLedgerEntry({
                  tenantId,
                  branchId: qc.branch_id,
                  locationId: targetLoc,
                  itemType: 'RAW_MATERIAL',
                  itemId: item.material_id,
                  rollId: roll.roll_id,
                  transactionType: 'IN',
                  sourceType: 'QC_INSPECTION',
                  sourceId: qc.qc_id,
                  quantityIn: toNumber(roll.received_weight),
                  createdBy: actorUserId,
                  session,
                })
              );
            }
          } else {
            postedLedgers.push(
              await postStockLedgerEntry({
                tenantId,
                branchId: qc.branch_id,
                locationId: targetLoc,
                itemType: 'RAW_MATERIAL',
                itemId: item.material_id,
                transactionType: 'IN',
                sourceType: 'QC_INSPECTION',
                sourceId: qc.qc_id,
                quantityIn: itemPass,
                createdBy: actorUserId,
                session,
              })
            );
          }
        }

        if (itemReject > 0 && item.is_roll_based) {
          await Roll.updateMany(
            {
              tenant_id: tenantId,
              grn_id: grn.grn_id,
              material_id: item.material_id,
              status: 'PENDING_QC',
            },
            { $set: { status: 'REJECTED' } },
            sessionOpt(session)
          );
        }
      }

      // Update GRN status
      const allQc = await QcInspection.find({
        tenant_id: tenantId,
        qc_type: 'INBOUND',
        grn_id: grn.grn_id,
        status: { $ne: 'CANCELLED' },
      })
        .session(session)
        .lean();
      const totalReceived = round3(
        grn.received_items_embedded.reduce((s, i) => s + toNumber(i.received_qty), 0)
      );
      const totalInspected = round3(
        allQc.reduce((s, q) => s + toNumber(q.inspected_qty), 0)
      );

      if (passedQty === 0 && rejectedQty > 0 && totalInspected >= totalReceived - 0.001) {
        grn.status = 'REJECTED';
      } else if (totalInspected >= totalReceived - 0.001) {
        grn.status = 'QC_APPROVED';
      } else {
        grn.status = 'PARTIALLY_QC_APPROVED';
      }
      await grn.save(sessionOpt(session));
    } else {
      // OUTBOUND QC: updates ProductionEntry status. Saleable FG stock enters via PACKAGING.
      const prod = await ProductionEntry.findOne({ tenant_id: tenantId, production_id: qc.production_id }).session(session);
      if (!prod) throw new ApiError(404, 'Referenced production entry not found.');

      const allQc = await QcInspection.find({
        tenant_id: tenantId,
        qc_type: 'OUTBOUND',
        production_id: prod.production_id,
        status: { $ne: 'CANCELLED' },
      })
        .session(session)
        .lean();
      const totalProduced = toNumber(prod.produced_qty);
      const totalInspected = round3(allQc.reduce((s, q) => s + toNumber(q.inspected_qty), 0));

      if (passedQty === 0 && rejectedQty > 0 && totalInspected >= totalProduced - 0.001) {
        prod.status = 'REJECTED';
      } else if (totalInspected >= totalProduced - 0.001) {
        prod.status = 'QC_APPROVED';
      } else {
        prod.status = 'PARTIALLY_QC_APPROVED';
      }
      await prod.save(sessionOpt(session));

      // Move linked Work Order to PACKAGING once outbound QC passes
      if (passedQty > 0 && prod.work_order_id) {
        await WorkOrder.updateOne(
          {
            tenant_id: tenantId,
            work_order_id: prod.work_order_id,
            status: { $in: ['PENDING', 'WORK_IN_PROCESS'] },
          },
          { $set: { status: 'PACKAGING' } },
          sessionOpt(session)
        );
      }
    }

    qc.status = passedQty > 0 ? 'APPROVED' : 'REJECTED';
    if (payload.remarks) qc.remarks = payload.remarks.trim();
    await qc.save(sessionOpt(session));

    await logAudit({ tenantId, userId: actorUserId, action: qc.status, module: 'QC_INSPECTION', recordId: qc.qc_id, session });
    return { qc_inspection: qc.toJSON(), stock_ledger_entries: postedLedgers };
  });
};

export const listQcInspectionsService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query);
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.qc_type) filter.qc_type = String(query.qc_type).toUpperCase();
  if (query.status) filter.status = String(query.status).toUpperCase();
  if (query.grn_id) filter.grn_id = String(query.grn_id).trim();
  if (query.production_id) filter.production_id = String(query.production_id).trim();

  const [items, total] = await Promise.all([
    QcInspection.find(filter).sort(sort).skip(skip).limit(limit),
    QcInspection.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};
