/**
 * @file Vehicle dispatch and delivery register service
 * Validates customer/invoice ownership and tracks delivery status without modifying invoice payment status.
 */
import { VehicleDispatch } from '../models/VehicleDispatch.model.js';
import { DeliveryRegister } from '../models/DeliveryRegister.model.js';
import { Customer } from '../models/Customer.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { SalesOrder } from '../models/SalesOrder.model.js';
import { ApiError } from '../utils/ApiError.js';
import { generateId } from '../utils/generateId.js';
import { generateDocumentNumber } from '../utils/docNumber.js';
import { sessionOpt, withTransaction } from '../utils/dbTransaction.js';
import { buildPaginatedResult, parsePagination } from '../utils/pagination.js';
import { applyBranchFilter, assertBranchAccess } from '../utils/branchScope.js';
import { logAudit } from './auditLog.service.js';
import { assertInvoicesNotAlreadyDispatched } from './quantityControl.service.js';

const syncSalesOrderDeliveryStatus = async (tenantId, dispatchId, deliveryStatus, session) => {
  if (!['DELIVERED', 'PARTIALLY_DELIVERED'].includes(deliveryStatus)) return;
  const dispatch = await VehicleDispatch.findOne({ tenant_id: tenantId, dispatch_id: dispatchId })
    .session(session)
    .lean();
  if (!dispatch) return;
  const invoiceIds = (dispatch.invoice_references_embedded || [])
    .map((ref) => ref.invoice_id)
    .filter(Boolean);
  if (invoiceIds.length === 0) return;

  const invoices = await SalesInvoice.find({
    tenant_id: tenantId,
    invoice_id: { $in: invoiceIds },
    sales_order_id: { $nin: [null, ''] },
  })
    .select('sales_order_id -_id')
    .session(session)
    .lean();
  const soIds = [...new Set(invoices.map((i) => i.sales_order_id).filter(Boolean))];
  if (soIds.length === 0) return;

  const eligibleStatuses =
    deliveryStatus === 'DELIVERED'
      ? ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION', 'FINISHED', 'PARTIALLY_DELIVERED']
      : ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION', 'FINISHED'];

  await SalesOrder.updateMany(
    {
      tenant_id: tenantId,
      sales_order_id: { $in: soIds },
      status: { $in: eligibleStatuses },
    },
    { $set: { status: deliveryStatus } },
    sessionOpt(session)
  );
};

export const createDispatchService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const customer = await Customer.findOne({ tenant_id: tenantId, customer_id: payload.customer_id })
      .session(session)
      .lean();
    if (!customer) throw new ApiError(404, 'Customer not found.');

    const invoiceRefs = [];
    const requestedRefs = payload.invoice_references_embedded || [];
    if (requestedRefs.length === 0) {
      throw new ApiError(400, 'Dispatch is only allowed against a posted Tax Invoice for a finished order.');
    }
    for (const ref of requestedRefs) {
      const inv = await SalesInvoice.findOne({
        tenant_id: tenantId,
        customer_id: customer.customer_id,
        invoice_id: ref.invoice_id,
      })
        .session(session)
        .lean();
      if (!inv) {
        throw new ApiError(404, `Sales invoice '${ref.invoice_id}' not found for this customer.`);
      }
      if (inv.status !== 'POSTED') {
        throw new ApiError(409, `Invoice '${inv.invoice_number}' must be POSTED before dispatch (current status: ${inv.status}).`);
      }
      if (inv.sales_order_id) {
        const so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: inv.sales_order_id })
          .session(session)
          .lean();
        if (so && !['FINISHED', 'PARTIALLY_DELIVERED'].includes(so.status)) {
          throw new ApiError(
            409,
            `Sales Order '${so.order_number}' must be FINISHED and invoiced before dispatch (current status: ${so.status}).`
          );
        }
      }
      invoiceRefs.push({ invoice_id: inv.invoice_id, invoice_number: inv.invoice_number });
    }

    await assertInvoicesNotAlreadyDispatched(
      tenantId,
      invoiceRefs.map((r) => r.invoice_id),
      { session }
    );

    const dispatchNumber = await generateDocumentNumber(VehicleDispatch, {
      tenantId,
      field: 'dispatch_number',
      prefix: 'DSP',
      session,
    });

    const [dispatch] = await VehicleDispatch.create(
      [
        {
          dispatch_id: generateId('DSP'),
          tenant_id: tenantId,
          branch_id: branchId,
          customer_id: customer.customer_id,
          dispatch_number: dispatchNumber,
          vehicle_number: payload.vehicle_number.trim().toUpperCase(),
          driver_name: payload.driver_name.trim(),
          driver_phone: payload.driver_phone.trim(),
          dispatch_date: payload.dispatch_date ? new Date(payload.dispatch_date) : new Date(),
          invoice_references_embedded: invoiceRefs,
          status: payload.status || 'DISPATCHED',
        },
      ],
      sessionOpt(session)
    );

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'VEHICLE_DISPATCH', recordId: dispatch.dispatch_id, session });
    return dispatch.toJSON();
  });
};

export const listDispatchesService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-dispatch_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.customer_id) filter.customer_id = String(query.customer_id).trim();
  if (query.status) filter.status = String(query.status).toUpperCase();

  const [items, total] = await Promise.all([
    VehicleDispatch.find(filter).sort(sort).skip(skip).limit(limit),
    VehicleDispatch.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};

export const createDeliveryService = async (tenantId, branchId, payload, actorUserId) => {
  return withTransaction(async (session) => {
    const dispatch = await VehicleDispatch.findOne({
      tenant_id: tenantId,
      branch_id: branchId,
      dispatch_id: payload.dispatch_id,
    }).session(session);
    if (!dispatch) throw new ApiError(404, 'Vehicle dispatch not found in this branch.');

    // Enforce: Delivery is only allowed for dispatches tied to POSTED invoices of FINISHED orders
    const dspInvRefs = dispatch.invoice_references_embedded || [];
    if (dspInvRefs.length === 0) {
      throw new ApiError(400, 'Delivery requires a dispatch linked to a posted Tax Invoice for a finished order.');
    }
    const dspInvs = await SalesInvoice.find({
      tenant_id: tenantId,
      invoice_id: { $in: dspInvRefs.map((r) => r.invoice_id) },
    })
      .session(session)
      .lean();
    for (const inv of dspInvs) {
      if (inv.status !== 'POSTED') {
        throw new ApiError(409, `Invoice '${inv.invoice_number}' must be POSTED before delivery (current status: ${inv.status}).`);
      }
      if (inv.sales_order_id) {
        const so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: inv.sales_order_id })
          .session(session)
          .lean();
        if (so && !['FINISHED', 'PARTIALLY_DELIVERED'].includes(so.status)) {
          throw new ApiError(
            409,
            `Sales Order '${so.order_number}' must be FINISHED and invoiced before delivery (current status: ${so.status}).`
          );
        }
      }
    }

    const deliveryNumber = await generateDocumentNumber(DeliveryRegister, {
      tenantId,
      field: 'delivery_number',
      prefix: 'DEL',
      session,
    });

    const maxDispatchQty = await (async () => {
      const invIds = (dispatch.invoice_references_embedded || []).map((r) => r.invoice_id).filter(Boolean);
      if (invIds.length === 0) return null;
      const invs = await SalesInvoice.find({ tenant_id: tenantId, invoice_id: { $in: invIds } }).session(session).lean();
      const total = invs.reduce((sum, i) => sum + (i.items_embedded || []).reduce((s, it) => s + Number(it.quantity || 0), 0), 0);
      return total > 0 ? total : null;
    })();

    const reqStatus = payload.delivery_status || 'PENDING';
    if (reqStatus === 'PARTIALLY_DELIVERED') {
      const qty = Number(payload.delivered_qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new ApiError(400, 'Delivered quantity must be greater than 0 for PARTIALLY_DELIVERED.');
      }
      if (maxDispatchQty !== null && qty >= maxDispatchQty) {
        throw new ApiError(
          400,
          `For PARTIALLY_DELIVERED, delivered quantity (${qty}) must be strictly less than total dispatched quantity (${maxDispatchQty}). Use DELIVERED for the full quantity.`
        );
      }
    }

    const [delivery] = await DeliveryRegister.create(
      [
        {
          delivery_id: generateId('DEL'),
          tenant_id: tenantId,
          branch_id: branchId,
          dispatch_id: dispatch.dispatch_id,
          customer_id: dispatch.customer_id,
          delivery_number: deliveryNumber,
          delivery_date: payload.delivery_date ? new Date(payload.delivery_date) : new Date(),
          delivery_address: payload.delivery_address.trim(),
          receiver_name: payload.receiver_name.trim(),
          receiver_phone: payload.receiver_phone.trim(),
          delivery_status: payload.delivery_status || 'PENDING',
          delivered_qty: payload.delivered_qty != null ? Number(payload.delivered_qty) : null,
          remarks: payload.remarks ? payload.remarks.trim() : '',
        },
      ],
      sessionOpt(session)
    );

    if (delivery.delivery_status === 'DELIVERED') {
      dispatch.status = 'DELIVERED';
      await dispatch.save(sessionOpt(session));
      await syncSalesOrderDeliveryStatus(tenantId, dispatch.dispatch_id, 'DELIVERED', session);
    } else if (delivery.delivery_status === 'PARTIALLY_DELIVERED') {
      dispatch.status = 'PARTIALLY_DELIVERED';
      await dispatch.save(sessionOpt(session));
      await syncSalesOrderDeliveryStatus(tenantId, dispatch.dispatch_id, 'PARTIALLY_DELIVERED', session);
    }

    await logAudit({ tenantId, userId: actorUserId, action: 'CREATE', module: 'DELIVERY_REGISTER', recordId: delivery.delivery_id, session });
    return delivery.toJSON();
  });
};

export const updateDeliveryStatusService = async (tenantId, deliveryId, payload, actorUserId, authContext = null) => {
  return withTransaction(async (session) => {
    const delivery = await DeliveryRegister.findOne({ tenant_id: tenantId, delivery_id: deliveryId }).session(session);
    if (!delivery) throw new ApiError(404, 'Delivery record not found.');
    if (authContext) assertBranchAccess(authContext, delivery.branch_id, 'delivery record');

    if (payload.delivery_status === 'PARTIALLY_DELIVERED') {
      const qty = payload.delivered_qty != null ? Number(payload.delivered_qty) : NaN;
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new ApiError(400, 'Delivered quantity must be greater than 0 for PARTIALLY_DELIVERED.');
      }
      const dsp = await VehicleDispatch.findOne({ tenant_id: tenantId, dispatch_id: delivery.dispatch_id }).session(session).lean();
      const invIds = (dsp?.invoice_references_embedded || []).map((r) => r.invoice_id).filter(Boolean);
      if (invIds.length > 0) {
        const invs = await SalesInvoice.find({ tenant_id: tenantId, invoice_id: { $in: invIds } }).session(session).lean();
        const total = invs.reduce((sum, i) => sum + (i.items_embedded || []).reduce((s, it) => s + Number(it.quantity || 0), 0), 0);
        if (total > 0 && qty >= total) {
          throw new ApiError(
            400,
            `For PARTIALLY_DELIVERED, delivered quantity (${qty}) must be strictly less than total dispatched quantity (${total}). Use DELIVERED for the full quantity.`
          );
        }
      }
    }

    delivery.delivery_status = payload.delivery_status;
    if (payload.delivered_qty !== undefined) {
      delivery.delivered_qty = payload.delivered_qty != null ? Number(payload.delivered_qty) : null;
    }
    if (payload.remarks !== undefined) delivery.remarks = payload.remarks.trim();
    await delivery.save(sessionOpt(session));

    if (['DELIVERED', 'PARTIALLY_DELIVERED'].includes(payload.delivery_status)) {
      await VehicleDispatch.updateOne(
        { tenant_id: tenantId, dispatch_id: delivery.dispatch_id },
        { $set: { status: payload.delivery_status } },
        sessionOpt(session)
      );
      await syncSalesOrderDeliveryStatus(tenantId, delivery.dispatch_id, payload.delivery_status, session);
    }

    await logAudit({ tenantId, userId: actorUserId, action: 'STATUS_UPDATE', module: 'DELIVERY_REGISTER', recordId: deliveryId, session });
    return delivery.toJSON();
  });
};

export const listDeliveriesService = async (tenantId, query = {}, authContext = null) => {
  const { page, limit, skip, sort } = parsePagination(query, '-delivery_date');
  const filter = { tenant_id: tenantId };
  if (authContext) {
    applyBranchFilter(filter, authContext, query.branch_id || null);
  } else if (query.branch_id) {
    filter.branch_id = String(query.branch_id).trim();
  }
  if (query.dispatch_id) filter.dispatch_id = String(query.dispatch_id).trim();
  if (query.delivery_status) filter.delivery_status = String(query.delivery_status).toUpperCase();

  const [items, total] = await Promise.all([
    DeliveryRegister.find(filter).sort(sort).skip(skip).limit(limit),
    DeliveryRegister.countDocuments(filter),
  ]);
  return buildPaginatedResult(items.map((d) => d.toJSON()), total, { page, limit });
};
