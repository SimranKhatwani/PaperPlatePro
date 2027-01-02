/**
 * @file End-to-End Transaction Traceability & Context Service.
 * Resolves the complete connected business context (Order Info, Process Info, Linked Refs chain)
 * from real MongoDB collections without inventing missing relationships or adding collections.
 *
 * Supported entity types:
 *  sales-order | work-order | material-issue | production-entry | qc-inspection |
 *  packaging | sales-invoice | dispatch | delivery | purchase-order | grn |
 *  return | financial-adjustment
 */
import { SalesOrder } from '../models/SalesOrder.model.js';
import { WorkOrder } from '../models/WorkOrder.model.js';
import { MaterialIssue } from '../models/MaterialIssue.model.js';
import { ProductionEntry } from '../models/ProductionEntry.model.js';
import { QcInspection } from '../models/QcInspection.model.js';
import { Packaging } from '../models/Packaging.model.js';
import { SalesInvoice } from '../models/SalesInvoice.model.js';
import { VehicleDispatch } from '../models/VehicleDispatch.model.js';
import { DeliveryRegister } from '../models/DeliveryRegister.model.js';
import { PurchaseOrder } from '../models/PurchaseOrder.model.js';
import { Grn } from '../models/Grn.model.js';
import { ReturnDoc } from '../models/Return.model.js';
import { FinancialAdjustment } from '../models/FinancialAdjustment.model.js';
import { Customer } from '../models/Customer.model.js';
import { Supplier } from '../models/Supplier.model.js';
import { FinishedGood } from '../models/FinishedGood.model.js';
import { RawMaterial } from '../models/RawMaterial.model.js';
import { ApiError } from '../utils/ApiError.js';
import { assertBranchAccess } from '../utils/branchScope.js';
import { toNumber } from '../utils/pagination.js';

const shortCode = (id, number) => {
  if (number && String(number).trim()) return String(number).trim();
  const raw = String(id || '').trim();
  if (!raw) return '—';
  if (/^[A-Z0-9]+-\d{4}-\d+$/i.test(raw) || /^[A-Z]+-\d{1,4}$/i.test(raw)) {
    return raw.toUpperCase();
  }
  const match = raw.match(/^([A-Za-z0-9]+)[_-]([A-Za-z0-9]{5,})$/);
  if (match) {
    return `${match[1].toUpperCase()}-${match[2].slice(0, 4).toUpperCase()}`;
  }
  return raw.replace(/_/g, '-');
};

const sumItems = (arr, field) =>
  Array.isArray(arr) ? Number(arr.reduce((s, i) => s + toNumber(i?.[field]), 0).toFixed(3)) : 0;

const joinNames = (arr, field) =>
  Array.isArray(arr)
    ? [...new Set(arr.map((i) => i?.[field]).filter(Boolean))].join(', ')
    : '';

const pushRef = (refs, { key, label, number, id, status, targetPage, extra }) => {
  if (!id && !number) return;
  refs.push({
    key,
    label,
    number: shortCode(id, number),
    id: id || number,
    status: status || null,
    targetPage: targetPage || null,
    extra: extra || null,
  });
};

const loadCustomer = async (tenantId, customerId) => {
  if (!customerId) return null;
  return Customer.findOne({ tenant_id: tenantId, customer_id: customerId }).lean();
};

const loadSupplier = async (tenantId, supplierId) => {
  if (!supplierId) return null;
  return Supplier.findOne({ tenant_id: tenantId, supplier_id: supplierId }).lean();
};

/**
 * Resolves full Sales-Order-anchored downstream/upstream chain starting from any sales-linked IDs.
 */
const buildSalesChainContext = async (tenantId, { soId, woId, prodId, qcId, pkgId, invId, dspId, delId }) => {
  let so = soId ? await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: soId }).lean() : null;
  let wo = woId ? await WorkOrder.findOne({ tenant_id: tenantId, work_order_id: woId }).lean() : null;
  let prod = prodId ? await ProductionEntry.findOne({ tenant_id: tenantId, production_id: prodId }).lean() : null;
  let qc = qcId ? await QcInspection.findOne({ tenant_id: tenantId, qc_id: qcId }).lean() : null;
  let pkg = pkgId ? await Packaging.findOne({ tenant_id: tenantId, packaging_id: pkgId }).lean() : null;
  let inv = invId ? await SalesInvoice.findOne({ tenant_id: tenantId, invoice_id: invId }).lean() : null;
  let dsp = dspId ? await VehicleDispatch.findOne({ tenant_id: tenantId, dispatch_id: dspId }).lean() : null;
  let del = delId ? await DeliveryRegister.findOne({ tenant_id: tenantId, delivery_id: delId }).lean() : null;

  // Walk UPSTREAM to discover parent references
  if (del && !dsp) {
    dsp = await VehicleDispatch.findOne({ tenant_id: tenantId, dispatch_id: del.dispatch_id }).lean();
  }
  if (dsp && !inv) {
    const firstInvId = dsp.invoice_references_embedded?.[0]?.invoice_id;
    if (firstInvId) inv = await SalesInvoice.findOne({ tenant_id: tenantId, invoice_id: firstInvId }).lean();
  }
  if (inv && !so && inv.sales_order_id) {
    so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: inv.sales_order_id }).lean();
  }
  if (pkg && !prod && pkg.production_id) {
    prod = await ProductionEntry.findOne({ tenant_id: tenantId, production_id: pkg.production_id }).lean();
  }
  if (qc && qc.qc_type === 'OUTBOUND') {
    if (!prod && qc.production_id) {
      prod = await ProductionEntry.findOne({ tenant_id: tenantId, production_id: qc.production_id }).lean();
    }
    if (!wo && qc.work_order_id) {
      wo = await WorkOrder.findOne({ tenant_id: tenantId, work_order_id: qc.work_order_id }).lean();
    }
  }
  if (prod && !wo && prod.work_order_id) {
    wo = await WorkOrder.findOne({ tenant_id: tenantId, work_order_id: prod.work_order_id }).lean();
  }
  if (wo && !so && wo.sales_order_id) {
    so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: wo.sales_order_id }).lean();
  }

  // Walk DOWNSTREAM to fill out connected references
  if (so && !wo) {
    wo = await WorkOrder.findOne({ tenant_id: tenantId, sales_order_id: so.sales_order_id, status: { $ne: 'CANCELLED' } })
      .sort({ createdAt: -1 })
      .lean();
  }
  const mis = wo
    ? await MaterialIssue.find({ tenant_id: tenantId, work_order_id: wo.work_order_id, status: { $ne: 'CANCELLED' } })
        .sort({ createdAt: -1 })
        .lean()
    : [];
  if (wo && !prod) {
    prod = await ProductionEntry.findOne({ tenant_id: tenantId, work_order_id: wo.work_order_id, status: { $ne: 'CANCELLED' } })
      .sort({ createdAt: -1 })
      .lean();
  }
  if (prod && !qc) {
    qc = await QcInspection.findOne({ tenant_id: tenantId, qc_type: 'OUTBOUND', production_id: prod.production_id })
      .sort({ createdAt: -1 })
      .lean();
  }
  if (prod && !pkg) {
    pkg = await Packaging.findOne({ tenant_id: tenantId, production_id: prod.production_id })
      .sort({ createdAt: -1 })
      .lean();
  }
  if (so && !inv) {
    inv = await SalesInvoice.findOne({ tenant_id: tenantId, sales_order_id: so.sales_order_id, status: { $ne: 'CANCELLED' } })
      .sort({ createdAt: -1 })
      .lean();
  }
  if (inv && !dsp) {
    dsp = await VehicleDispatch.findOne({
      tenant_id: tenantId,
      'invoice_references_embedded.invoice_id': inv.invoice_id,
    })
      .sort({ createdAt: -1 })
      .lean();
  }
  if (dsp && !del) {
    del = await DeliveryRegister.findOne({ tenant_id: tenantId, dispatch_id: dsp.dispatch_id })
      .sort({ createdAt: -1 })
      .lean();
  }

  const customerId = so?.customer_id || inv?.customer_id || dsp?.customer_id || del?.customer_id || null;
  const customer = await loadCustomer(tenantId, customerId);

  const productName =
    joinNames(so?.items_embedded, 'product_name') ||
    joinNames(wo?.production_items_embedded, 'product_name') ||
    joinNames(prod?.output_items_embedded, 'product_name') ||
    joinNames(inv?.items_embedded, 'product_name') ||
    '';

  const firstProductId =
    so?.items_embedded?.[0]?.product_id ||
    wo?.production_items_embedded?.[0]?.product_id ||
    prod?.output_items_embedded?.[0]?.product_id ||
    inv?.items_embedded?.[0]?.product_id ||
    null;

  let resolvedProductName = productName;
  if (!resolvedProductName && firstProductId) {
    const fg = await FinishedGood.findOne({ tenant_id: tenantId, product_id: firstProductId }).lean();
    if (fg) resolvedProductName = fg.product_name;
  }

  const orderContext = so
    ? {
        kind: 'SALES_ORDER',
        order_number: so.order_number,
        order_id: so.sales_order_id,
        order_date: so.order_date,
        delivery_date: so.expected_delivery_date,
        party_label: 'Customer',
        party_name: customer?.customer_name || so.customer_id,
        party_contact: [customer?.phone, customer?.email].filter(Boolean).join(' · ') || null,
        item_name: resolvedProductName || '—',
        ordered_qty: sumItems(so.items_embedded, 'ordered_qty'),
        unit: so.items_embedded?.[0]?.unit || '',
        order_status: so.status,
      }
    : inv || dsp || del
      ? {
          kind: 'UNLINKED_SALE',
          order_number: null,
          party_label: 'Customer',
          party_name: customer?.customer_name || customerId || '—',
          party_contact: [customer?.phone, customer?.email].filter(Boolean).join(' · ') || null,
          item_name: resolvedProductName || '—',
          note: 'Not linked to Sales Order',
        }
      : {
          kind: 'UNALLOCATED',
          order_number: null,
          party_label: null,
          party_name: null,
          item_name: resolvedProductName || '—',
          note: 'Not linked to Sales Order (General / Unallocated Stock)',
        };

  const refs = [];
  if (so) pushRef(refs, { key: 'SO', label: 'Sales Order', number: so.order_number, id: so.sales_order_id, status: so.status, targetPage: 'sales' });
  if (wo) pushRef(refs, { key: 'WO', label: 'Work Order', number: wo.work_order_number, id: wo.work_order_id, status: wo.status, targetPage: 'production' });
  if (mis.length > 0) {
    const rmIds = [...new Set(mis.flatMap((m) => (m.materials_embedded || []).map((it) => it.material_id)).filter(Boolean))];
    if (rmIds.length > 0) {
      const rmDocs = await RawMaterial.find({ tenant_id: tenantId, material_id: { $in: rmIds } })
        .select('material_id item_code material_name -_id')
        .lean();
      const rmCodes = rmIds.map((rid) => {
        const doc = rmDocs.find((d) => d.material_id === rid);
        return doc?.item_code || shortCode(rid);
      });
      const rmNames = rmDocs.map((d) => d.material_name).filter(Boolean).join(', ');
      pushRef(refs, {
        key: 'RM',
        label: rmNames ? `Raw Material: ${rmNames}` : 'Raw Material',
        number: rmCodes.join(', '),
        id: rmIds[0],
        status: mis[0].status,
        targetPage: 'inventory',
      });
    }
  }
  if (prod) pushRef(refs, { key: 'PRD', label: 'Production Entry', number: shortCode(prod.production_id), id: prod.production_id, status: prod.status, targetPage: 'production' });
  if (qc) pushRef(refs, { key: 'QC', label: 'Outbound QC', number: shortCode(qc.qc_id), id: qc.qc_id, status: qc.status, targetPage: 'qc' });
  if (pkg) pushRef(refs, { key: 'PKG', label: 'Packaging', number: shortCode(pkg.packaging_id), id: pkg.packaging_id, status: pkg.status, targetPage: 'production' });
  if (inv) pushRef(refs, { key: 'INV', label: 'Tax Invoice', number: inv.invoice_number, id: inv.invoice_id, status: inv.status, targetPage: 'sales' });
  if (dsp) pushRef(refs, { key: 'DSP', label: 'Dispatch', number: dsp.dispatch_number, id: dsp.dispatch_id, status: dsp.status, targetPage: 'dispatch' });
  if (del) pushRef(refs, { key: 'DEL', label: 'Delivery', number: del.delivery_number, id: del.delivery_id, status: del.delivery_status, targetPage: 'dispatch' });

  return { orderContext, linkedRefs: refs, docs: { so, wo, mis, prod, qc, pkg, inv, dsp, del, customer } };
};

/**
 * Resolves full Purchase-anchored context: PO → GRN → Inbound QC → Supplier.
 */
const buildPurchaseChainContext = async (tenantId, { poId, grnId, qcId }) => {
  let qc = qcId ? await QcInspection.findOne({ tenant_id: tenantId, qc_id: qcId }).lean() : null;
  let grn = grnId ? await Grn.findOne({ tenant_id: tenantId, grn_id: grnId }).lean() : null;
  let po = poId ? await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: poId }).lean() : null;

  if (qc && qc.qc_type === 'INBOUND' && !grn && qc.grn_id) {
    grn = await Grn.findOne({ tenant_id: tenantId, grn_id: qc.grn_id }).lean();
  }
  if (grn && !po && grn.po_id) {
    po = await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: grn.po_id }).lean();
  }
  if (po && !grn) {
    grn = await Grn.findOne({ tenant_id: tenantId, po_id: po.po_id, status: { $ne: 'CANCELLED' } })
      .sort({ createdAt: -1 })
      .lean();
  }
  if (grn && !qc) {
    qc = await QcInspection.findOne({ tenant_id: tenantId, qc_type: 'INBOUND', grn_id: grn.grn_id })
      .sort({ createdAt: -1 })
      .lean();
  }

  const supplierId = po?.supplier_id || grn?.supplier_id || null;
  const supplier = await loadSupplier(tenantId, supplierId);

  let materialNames =
    joinNames(grn?.received_items_embedded, 'material_name') ||
    joinNames(po?.items_embedded, 'material_name') ||
    '';
  if (!materialNames) {
    const firstMatId = grn?.received_items_embedded?.[0]?.material_id || po?.items_embedded?.[0]?.material_id;
    if (firstMatId) {
      const rm = await RawMaterial.findOne({ tenant_id: tenantId, material_id: firstMatId }).lean();
      if (rm) materialNames = rm.material_name;
    }
  }

  const orderContext = {
    kind: 'PURCHASE_ORDER',
    order_number: po?.po_number || null,
    order_id: po?.po_id || null,
    order_date: po?.po_date || grn?.received_date || null,
    delivery_date: po?.expected_delivery_date || null,
    party_label: 'Supplier',
    party_name: supplier?.supplier_name || supplierId || '—',
    party_contact: [supplier?.phone, supplier?.email].filter(Boolean).join(' · ') || null,
    item_name: materialNames || '—',
    ordered_qty: po ? sumItems(po.items_embedded, 'ordered_qty') : grn ? sumItems(grn.received_items_embedded, 'received_qty') : null,
    unit: po?.items_embedded?.[0]?.unit || grn?.received_items_embedded?.[0]?.unit || '',
    order_status: po?.status || grn?.status || null,
    supplier_bill_number: grn?.supplier_bill_number || null,
  };

  const refs = [];
  if (po) pushRef(refs, { key: 'PO', label: 'Purchase Order', number: po.po_number, id: po.po_id, status: po.status, targetPage: 'purchase' });
  if (grn) pushRef(refs, { key: 'GRN', label: 'GRN Receipt', number: grn.grn_number, id: grn.grn_id, status: grn.status, targetPage: 'purchase' });
  if (qc) pushRef(refs, { key: 'QC', label: 'Inbound QC', number: shortCode(qc.qc_id), id: qc.qc_id, status: qc.status, targetPage: 'qc' });

  return { orderContext, linkedRefs: refs, docs: { po, grn, qc, supplier } };
};

export const getTransactionTraceabilityService = async (tenantId, entityType, entityId, authContext = null) => {
  const type = String(entityType || '').trim().toLowerCase();
  const id = String(entityId || '').trim();
  if (!type || !id) throw new ApiError(400, 'Entity type and ID are required.');

  const assertBranch = (branchId) => {
    if (authContext && branchId) assertBranchAccess(authContext, branchId, type);
  };

  if (type === 'sales-order') {
    const so = await SalesOrder.findOne({ tenant_id: tenantId, sales_order_id: id }).lean();
    if (!so) throw new ApiError(404, 'Sales order not found.');
    assertBranch(so.branch_id);
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { soId: id });
    return {
      orderContext,
      processContext: {
        name: 'Sales Order',
        number: so.order_number,
        date: so.order_date,
        qty: sumItems(so.items_embedded, 'ordered_qty'),
        status: so.status,
      },
      linkedRefs,
    };
  }

  if (type === 'work-order') {
    const wo = await WorkOrder.findOne({ tenant_id: tenantId, work_order_id: id }).lean();
    if (!wo) throw new ApiError(404, 'Work order not found.');
    assertBranch(wo.branch_id);
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { woId: id });
    return {
      orderContext,
      processContext: {
        name: 'Work Order',
        number: wo.work_order_number,
        date: wo.start_date || wo.createdAt,
        qty: sumItems(wo.production_items_embedded, 'planned_qty'),
        status: wo.status,
      },
      linkedRefs,
    };
  }

  if (type === 'material-issue') {
    const mi = await MaterialIssue.findOne({ tenant_id: tenantId, issue_id: id }).lean();
    if (!mi) throw new ApiError(404, 'Material issue not found.');
    assertBranch(mi.branch_id);
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { woId: mi.work_order_id });
    return {
      orderContext,
      processContext: {
        name: 'Material Issue',
        number: shortCode(mi.issue_id),
        date: mi.issue_date || mi.createdAt,
        qty: sumItems(mi.materials_embedded, 'issued_qty'),
        status: mi.status,
      },
      linkedRefs,
    };
  }

  if (type === 'production-entry') {
    const prod = await ProductionEntry.findOne({ tenant_id: tenantId, production_id: id }).lean();
    if (!prod) throw new ApiError(404, 'Production entry not found.');
    assertBranch(prod.branch_id);
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { prodId: id });
    return {
      orderContext,
      processContext: {
        name: 'Production Entry',
        number: shortCode(prod.production_id),
        date: prod.production_date || prod.createdAt,
        qty: toNumber(prod.produced_qty),
        status: prod.status,
      },
      linkedRefs,
    };
  }

  if (type === 'qc-inspection') {
    const qc = await QcInspection.findOne({ tenant_id: tenantId, qc_id: id }).lean();
    if (!qc) throw new ApiError(404, 'QC inspection not found.');
    assertBranch(qc.branch_id);
    if (qc.qc_type === 'INBOUND') {
      const { orderContext, linkedRefs } = await buildPurchaseChainContext(tenantId, { qcId: id });
      return {
        orderContext,
        processContext: {
          name: 'Inbound QC Inspection',
          number: shortCode(qc.qc_id),
          date: qc.inspection_date || qc.createdAt,
          qty: toNumber(qc.inspected_qty),
          passed_qty: toNumber(qc.passed_qty),
          rejected_qty: toNumber(qc.rejected_qty),
          status: qc.status,
        },
        linkedRefs,
      };
    }
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { qcId: id });
    return {
      orderContext,
      processContext: {
        name: 'Outbound QC Inspection',
        number: shortCode(qc.qc_id),
        date: qc.inspection_date || qc.createdAt,
        qty: toNumber(qc.inspected_qty),
        passed_qty: toNumber(qc.passed_qty),
        rejected_qty: toNumber(qc.rejected_qty),
        status: qc.status,
      },
      linkedRefs,
    };
  }

  if (type === 'packaging') {
    const pkg = await Packaging.findOne({ tenant_id: tenantId, packaging_id: id }).lean();
    if (!pkg) throw new ApiError(404, 'Packaging record not found.');
    assertBranch(pkg.branch_id);
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { pkgId: id });
    return {
      orderContext,
      processContext: {
        name: 'Packaging',
        number: shortCode(pkg.packaging_id),
        date: pkg.packaging_date || pkg.createdAt,
        qty: toNumber(pkg.packed_qty),
        status: pkg.status,
      },
      linkedRefs,
    };
  }

  if (type === 'sales-invoice') {
    const inv = await SalesInvoice.findOne({ tenant_id: tenantId, invoice_id: id }).lean();
    if (!inv) throw new ApiError(404, 'Sales invoice not found.');
    assertBranch(inv.branch_id);
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { invId: id });
    return {
      orderContext,
      processContext: {
        name: 'Tax Invoice',
        number: inv.invoice_number,
        date: inv.invoice_date,
        qty: sumItems(inv.items_embedded, 'quantity'),
        status: inv.status,
      },
      linkedRefs,
    };
  }

  if (type === 'dispatch') {
    const dsp = await VehicleDispatch.findOne({ tenant_id: tenantId, dispatch_id: id }).lean();
    if (!dsp) throw new ApiError(404, 'Dispatch not found.');
    assertBranch(dsp.branch_id);
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { dspId: id });
    return {
      orderContext,
      processContext: {
        name: 'Vehicle Dispatch',
        number: dsp.dispatch_number,
        date: dsp.dispatch_date,
        status: dsp.status,
      },
      linkedRefs,
    };
  }

  if (type === 'delivery') {
    const del = await DeliveryRegister.findOne({ tenant_id: tenantId, delivery_id: id }).lean();
    if (!del) throw new ApiError(404, 'Delivery record not found.');
    assertBranch(del.branch_id);
    const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { delId: id });
    return {
      orderContext,
      processContext: {
        name: 'Delivery Register',
        number: del.delivery_number,
        date: del.delivery_date,
        qty: del.delivered_qty != null ? toNumber(del.delivered_qty) : undefined,
        status: del.delivery_status,
      },
      linkedRefs,
    };
  }

  if (type === 'purchase-order') {
    const po = await PurchaseOrder.findOne({ tenant_id: tenantId, po_id: id }).lean();
    if (!po) throw new ApiError(404, 'Purchase order not found.');
    assertBranch(po.branch_id);
    const { orderContext, linkedRefs } = await buildPurchaseChainContext(tenantId, { poId: id });
    return {
      orderContext,
      processContext: {
        name: 'Purchase Order',
        number: po.po_number,
        date: po.po_date,
        qty: sumItems(po.items_embedded, 'ordered_qty'),
        status: po.status,
      },
      linkedRefs,
    };
  }

  if (type === 'grn') {
    const grn = await Grn.findOne({ tenant_id: tenantId, grn_id: id }).lean();
    if (!grn) throw new ApiError(404, 'GRN not found.');
    assertBranch(grn.branch_id);
    const { orderContext, linkedRefs } = await buildPurchaseChainContext(tenantId, { grnId: id });
    return {
      orderContext,
      processContext: {
        name: 'GRN Receipt',
        number: grn.grn_number,
        date: grn.received_date,
        qty: sumItems(grn.received_items_embedded, 'received_qty'),
        status: grn.status,
      },
      linkedRefs,
    };
  }

  if (type === 'return') {
    const ret = await ReturnDoc.findOne({ tenant_id: tenantId, return_id: id }).lean();
    if (!ret) throw new ApiError(404, 'Return document not found.');
    assertBranch(ret.branch_id);
    if (ret.return_type === 'SALES_RETURN') {
      const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { invId: ret.source_id });
      pushRef(linkedRefs, { key: 'RET', label: 'Sales Return', number: ret.return_number, id: ret.return_id, status: ret.status, targetPage: 'returns' });
      return {
        orderContext,
        processContext: {
          name: 'Sales Return',
          number: ret.return_number,
          date: ret.return_date,
          qty: sumItems(ret.items_embedded, 'quantity'),
          status: ret.status,
        },
        linkedRefs,
      };
    }
    const { orderContext, linkedRefs } = await buildPurchaseChainContext(tenantId, { grnId: ret.source_id });
    pushRef(linkedRefs, { key: 'RET', label: 'Purchase Return', number: ret.return_number, id: ret.return_id, status: ret.status, targetPage: 'returns' });
    return {
      orderContext,
      processContext: {
        name: 'Purchase Return',
        number: ret.return_number,
        date: ret.return_date,
        qty: sumItems(ret.items_embedded, 'quantity'),
        status: ret.status,
      },
      linkedRefs,
    };
  }

  if (type === 'financial-adjustment') {
    const adj = await FinancialAdjustment.findOne({ tenant_id: tenantId, adjustment_id: id }).lean();
    if (!adj) throw new ApiError(404, 'Financial adjustment not found.');
    assertBranch(adj.branch_id);
    const refId = adj.reference_id || null;
    const refType = String(adj.reference_type || '').toUpperCase();
    const adjNum = adj.adjustment_number || shortCode(adj.adjustment_id);
    if (refId && (refType === 'SALES_INVOICE' || (!refType && String(adj.adjustment_type || '').startsWith('CUSTOMER_')))) {
      const { orderContext, linkedRefs } = await buildSalesChainContext(tenantId, { invId: refId });
      return {
        orderContext,
        processContext: { name: 'Financial Adjustment', number: adjNum, date: adj.adjustment_date, status: adj.status },
        linkedRefs,
      };
    }
    if (refId && (refType === 'GRN' || refType === 'PO' || (!refType && String(adj.adjustment_type || '').startsWith('SUPPLIER_')))) {
      const { orderContext, linkedRefs } = await buildPurchaseChainContext(tenantId, {
        grnId: refType === 'GRN' ? refId : null,
        poId: refType === 'PO' ? refId : null,
      });
      return {
        orderContext,
        processContext: { name: 'Financial Adjustment', number: adjNum, date: adj.adjustment_date, status: adj.status },
        linkedRefs,
      };
    }
    const customer = adj.customer_id ? await loadCustomer(tenantId, adj.customer_id) : null;
    const supplier = adj.supplier_id ? await loadSupplier(tenantId, adj.supplier_id) : null;
    return {
      orderContext: {
        kind: customer ? 'PARTY_ONLY' : supplier ? 'PARTY_ONLY' : 'MANUAL',
        party_label: customer ? 'Customer' : supplier ? 'Supplier' : null,
        party_name: customer?.customer_name || supplier?.supplier_name || null,
        note: !customer && !supplier ? 'Manual / Miscellaneous Adjustment (No Order Linked)' : null,
      },
      processContext: { name: 'Financial Adjustment', number: adjNum, date: adj.adjustment_date, status: adj.status },
      linkedRefs: [],
    };
  }

  throw new ApiError(400, `Unsupported traceability entity type '${entityType}'.`);
};
