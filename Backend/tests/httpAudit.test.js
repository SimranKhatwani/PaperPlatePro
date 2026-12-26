/**
 * @file Live Express HTTP E2E audit suite against MongoDB Atlas (paper_plate_erp).
 * Uses isolated temporary tenants (TNT_AUD*) and cleans up 100% of test records in finally.
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { Plan } from '../src/models/Plan.model.js';
import { Subscription } from '../src/models/Subscription.model.js';
import { Tenant } from '../src/models/Tenant.model.js';
import { Branch } from '../src/models/Branch.model.js';
import { User } from '../src/models/User.model.js';
import { ROLES, ROLE_DEFINITIONS } from '../src/rbac/roles.js';

await connectDatabase();
console.log('CONNECTED_DB:', mongoose.connection.name);
assert.equal(mongoose.connection.name, 'paper_plate_erp', 'Expected paper_plate_erp database');

const app = createApp();
const server = app.listen(0);
await new Promise((r) => server.once('listening', r));
const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';

let passed = 0;
let failed = 0;

async function testApi(label, fn) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failed++;
    console.error('FAIL:', label, '->', err.message);
  }
}

async function req(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json, headers: res.headers };
}

const ts = Date.now();
const pid = 'PLAN_AUD_' + ts;
const t1 = 'TNT_AUD1_' + ts;
const t2 = 'TNT_AUD2_' + ts;
const b1 = 'BRN_AUD1_' + ts;
const b2 = 'BRN_AUD2_' + ts;
const uAdmin = 'USR_ADM_' + ts;
const uBranch = 'USR_BRN_' + ts;
const uStaff = 'USR_STF_' + ts;
const pass = 'AuditPass123!';

try {
  const hash = await bcrypt.hash(pass, 10);
  await Plan.create({ plan_id: pid, plan_name: 'Audit Plan', branch_limit: 2, user_limit: 10, price: '999', billing_cycle: 'MONTHLY', status: 'ACTIVE' });
  await Tenant.create([
    { tenant_id: t1, business_name: 'Audit Co 1', phone: '9999999991', email: t1.toLowerCase() + '@a.local', GSTIN: '27AAACB1234F1Z5', PAN: 'AAACB1234F', status: 'ACTIVE' },
    { tenant_id: t2, business_name: 'Audit Co 2', phone: '9999999992', email: t2.toLowerCase() + '@a.local', GSTIN: '27AAACB1234F1Z6', PAN: 'AAACB1234G', status: 'ACTIVE' },
  ]);
  await Subscription.create({ subscription_id: 'SUB_AUD_' + ts, tenant_id: t1, plan_id: pid, start_date: new Date(), end_date: new Date(Date.now() + 86400000 * 30), status: 'ACTIVE' });
  await Branch.create([
    { branch_id: b1, tenant_id: t1, branch_name: 'Plant 1', address: 'Addr 1', GSTIN: '27AAACB1234F1Z5', is_active: true },
    { branch_id: b2, tenant_id: t1, branch_name: 'Plant 2', address: 'Addr 2', GSTIN: '27AAACB1234F1Z5', is_active: true },
  ]);
  await User.create([
    { user_id: uAdmin, tenant_id: t1, name: 'Admin', email: 'admin@a.local', password_hash: hash, status: 'ACTIVE', role_assignments_embedded: [{ role_id: ROLE_DEFINITIONS[ROLES.TENANT_ADMIN].role_id, role_name: ROLES.TENANT_ADMIN, branch_id: null, branch_scope: 'ALL', assigned_permissions: [] }] },
    { user_id: uBranch, tenant_id: t1, name: 'BranchMgr', email: 'bm@a.local', password_hash: hash, status: 'ACTIVE', role_assignments_embedded: [{ role_id: ROLE_DEFINITIONS[ROLES.BRANCH_MANAGER].role_id, role_name: ROLES.BRANCH_MANAGER, branch_id: b1, branch_scope: 'ASSIGNED', assigned_permissions: [] }] },
    { user_id: uStaff, tenant_id: t1, name: 'Staff', email: 'staff@a.local', password_hash: hash, status: 'ACTIVE', role_assignments_embedded: [{ role_id: ROLE_DEFINITIONS[ROLES.STAFF].role_id, role_name: ROLES.STAFF, branch_id: b1, branch_scope: 'ASSIGNED', assigned_permissions: ['inventory:view'] }] },
  ]);

  let adminTok, bmTok, staffTok;

  // Health & security
  await testApi('GET /health', async () => { const r = await req('GET', '/health'); assert.equal(r.status, 200); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); });
  await testApi('GET /unknown -> 404', async () => { const r = await req('GET', '/unknown'); assert.equal(r.status, 404); });
  await testApi('POST /auth/login malformed JSON -> 400', async () => { const r = await req('POST', '/auth/login', { body: '{bad json' }); assert.equal(r.status, 400); assert.equal(r.json.code, 'INVALID_JSON'); });
  await testApi('POST /auth/login injection -> 400', async () => { const r = await req('POST', '/auth/login', { body: { email: { $ne: null }, password: 'x', tenant_id: t1 } }); assert.equal(r.status, 400); });
  await testApi('GET /auth/me unauth -> 401', async () => { const r = await req('GET', '/auth/me'); assert.equal(r.status, 401); });

  // Auth
  await testApi('POST /auth/login invalid pwd -> 401', async () => { const r = await req('POST', '/auth/login', { body: { tenant_id: t1, email: 'admin@a.local', password: 'wrong' } }); assert.equal(r.status, 401); });
  await testApi('POST /auth/login admin -> 200', async () => { const r = await req('POST', '/auth/login', { body: { tenant_id: t1, email: 'admin@a.local', password: pass } }); assert.equal(r.status, 200); assert.equal('password_hash' in r.json.data.user, false); adminTok = r.json.data.token; });
  await testApi('POST /auth/login branch mgr -> 200', async () => { const r = await req('POST', '/auth/login', { body: { tenant_id: t1, email: 'bm@a.local', password: pass } }); assert.equal(r.status, 200); bmTok = r.json.data.token; });
  await testApi('POST /auth/login staff -> 200', async () => { const r = await req('POST', '/auth/login', { body: { tenant_id: t1, email: 'staff@a.local', password: pass } }); assert.equal(r.status, 200); staffTok = r.json.data.token; });
  await testApi('GET /auth/me -> 200', async () => { const r = await req('GET', '/auth/me', { token: adminTok }); assert.equal(r.status, 200); assert.equal(r.json.data.user.user_id, uAdmin); });

  // Cross-tenant, branch isolation & RBAC
  await testApi('Cross-tenant header -> 403', async () => { const r = await req('GET', '/customers', { token: adminTok, headers: { 'x-tenant-id': t2 } }); assert.equal(r.status, 403); });
  await testApi('Branch manager GET other branch POs -> 403', async () => { const r = await req('GET', '/purchase-orders?branch_id=' + b2, { token: bmTok }); assert.equal(r.status, 403); });
  await testApi('Branch manager GET other branch dashboard -> 403', async () => { const r = await req('GET', '/dashboard?branch_id=' + b2, { token: bmTok }); assert.equal(r.status, 403); });
  await testApi('Branch manager GET other branch report -> 403', async () => { const r = await req('GET', '/reports/sales?branch_id=' + b2, { token: bmTok }); assert.equal(r.status, 403); });
  await testApi('Staff allowed inventory:view -> 200', async () => { const r = await req('GET', '/inventory/summary?branch_id=' + b1, { token: staffTok }); assert.equal(r.status, 200); });
  await testApi('Staff denied customers:read -> 403', async () => { const r = await req('GET', '/customers', { token: staffTok }); assert.equal(r.status, 403); });
  await testApi('Staff denied other branch inventory -> 403', async () => { const r = await req('GET', '/inventory/summary?branch_id=' + b2, { token: staffTok }); assert.equal(r.status, 403); });

  // Branch subscription limit
  await testApi('POST /branches exceeds limit -> 403', async () => { const r = await req('POST', '/branches', { token: adminTok, body: { branch_name: 'Plant 3', address: 'Addr 3' } }); assert.equal(r.status, 403); assert.equal(r.json.code, 'BRANCH_LIMIT_EXCEEDED'); });

  let cusId, supId, rmId, fgId, rmLoc1, rmLoc2, fgLoc, poId, grnId, rollId, inQcId, woId, peId, outQcId, soId, invId, retId, adjId, dspId, delId;
  await testApi('GET /tenants/me -> 200', async () => { const r = await req('GET', '/tenants/me', { token: adminTok }); assert.equal(r.status, 200); });
  await testApi('GET /users -> 200', async () => { const r = await req('GET', '/users', { token: adminTok }); assert.equal(r.status, 200); });
  await testApi('GET /branches -> 200', async () => { const r = await req('GET', '/branches', { token: adminTok }); assert.equal(r.status, 200); });

  // Master data & inventory
  await testApi('POST /customers -> 201', async () => { const r = await req('POST', '/customers', { token: adminTok, body: { customer_name: 'HTTP Customer', phone: '9876543210', GSTIN: '27AAACM1234F1Z1' } }); assert.equal(r.status, 201); cusId = r.json.data.customer_id; });
  await testApi('POST /suppliers -> 201', async () => { const r = await req('POST', '/suppliers', { token: adminTok, body: { supplier_name: 'HTTP Supplier', phone: '9123456780', GSTIN: '27AAACK1234F1Z1' } }); assert.equal(r.status, 201); supId = r.json.data.supplier_id; });
  await testApi('POST /raw-materials -> 201', async () => { const r = await req('POST', '/raw-materials', { token: adminTok, body: { material_name: 'HTTP Kraft Roll', category: 'Paper', unit: 'KG', HSN: '4804', GST_rate: 12, reorder_level: 20 } }); assert.equal(r.status, 201); rmId = r.json.data.material_id; });
  await testApi('POST /finished-goods -> 201', async () => { const r = await req('POST', '/finished-goods', { token: adminTok, body: { product_name: 'HTTP 8in Plate', category: 'Plates', unit: 'PACK', size: '8in', HSN: '4823', GST_rate: 12, BOM_embedded: [{ material_id: rmId, quantity_per_unit: 0.5, unit: 'KG' }] } }); assert.equal(r.status, 201); fgId = r.json.data.product_id; });
  await testApi('POST /stock-locations (RM1) -> 201', async () => { const r = await req('POST', '/stock-locations', { token: adminTok, body: { branch_id: b1, location_name: 'RM Store 1', location_code: 'RM1', location_type: 'RAW_MATERIAL_STORE' } }); assert.equal(r.status, 201); rmLoc1 = r.json.data.location_id; });
  await testApi('POST /stock-locations (RM2) -> 201', async () => { const r = await req('POST', '/stock-locations', { token: adminTok, body: { branch_id: b1, location_name: 'RM Store 2', location_code: 'RM2', location_type: 'RAW_MATERIAL_STORE' } }); assert.equal(r.status, 201); rmLoc2 = r.json.data.location_id; });
  await testApi('POST /stock-locations (FG1) -> 201', async () => { const r = await req('POST', '/stock-locations', { token: adminTok, body: { branch_id: b1, location_name: 'FG Store 1', location_code: 'FG1', location_type: 'FINISHED_GOODS_STORE' } }); assert.equal(r.status, 201); fgLoc = r.json.data.location_id; });
  await testApi('PUT /stock-locations/:id invalid empty -> 400', async () => { const r = await req('PUT', '/stock-locations/' + rmLoc1, { token: adminTok, body: {} }); assert.equal(r.status, 400); });

  // Purchase -> GRN -> Inbound QC -> Transfer -> Negative Stock
  await testApi('POST /purchase-orders -> 201', async () => { const r = await req('POST', '/purchase-orders', { token: adminTok, body: { branch_id: b1, supplier_id: supId, items_embedded: [{ material_id: rmId, ordered_qty: 100, unit_price: 80 }] } }); assert.equal(r.status, 201); poId = r.json.data.po_id; });
  await testApi('PUT /purchase-orders/:id invalid empty -> 400', async () => { const r = await req('PUT', '/purchase-orders/' + poId, { token: adminTok, body: {} }); assert.equal(r.status, 400); });
  await testApi('POST /purchase-orders/:id/approve -> 200', async () => { const r = await req('POST', '/purchase-orders/' + poId + '/approve', { token: adminTok }); assert.equal(r.status, 200); assert.equal(r.json.data.status, 'APPROVED'); });
  await testApi('POST /grns -> 201', async () => { const r = await req('POST', '/grns', { token: adminTok, body: { branch_id: b1, po_id: poId, supplier_bill_number: 'SB-HTTP-1', supplier_bill_date: new Date().toISOString(), bill_amount: 4480, received_items_embedded: [{ material_id: rmId, received_qty: 50, is_roll_based: true, location_id: rmLoc1, rolls: [{ roll_number: 'HR-' + ts, received_weight: 50 }] }] } }); assert.equal(r.status, 201); grnId = r.json.data.grn.grn_id; rollId = r.json.data.rolls_created[0].roll_id; });
  await testApi('POST /qc-inspections (INBOUND) -> 201', async () => { const r = await req('POST', '/qc-inspections', { token: adminTok, body: { branch_id: b1, qc_type: 'INBOUND', grn_id: grnId, inspected_qty: 50, passed_qty: 50, rejected_qty: 0 } }); assert.equal(r.status, 201); inQcId = r.json.data.qc_id; });
  await testApi('POST /qc-inspections/:id/approve -> 200', async () => { const r = await req('POST', '/qc-inspections/' + inQcId + '/approve', { token: adminTok, body: {} }); assert.equal(r.status, 200); });
  await testApi('POST /inventory/transfer -> 201', async () => { const r = await req('POST', '/inventory/transfer', { token: adminTok, body: { branch_id: b1, from_location_id: rmLoc1, to_location_id: rmLoc2, item_type: 'RAW_MATERIAL', item_id: rmId, roll_id: rollId, quantity: 10 } }); assert.equal(r.status, 201); });
  await testApi('GET /rolls/:id current_location -> RM2', async () => { const r = await req('GET', '/rolls/' + rollId, { token: adminTok }); assert.equal(r.status, 200); assert.equal(r.json.data.current_location.location_id, rmLoc2); });
  await testApi('POST /inventory/adjust negative blocked -> 409', async () => { const r = await req('POST', '/inventory/adjust', { token: adminTok, body: { branch_id: b1, location_id: rmLoc2, item_type: 'RAW_MATERIAL', item_id: rmId, direction: 'OUT', quantity: 999 } }); assert.equal(r.status, 409); });

  // Production -> Material Issue -> Production Entry -> Outbound QC -> Packaging
  await testApi('POST /work-orders -> 201', async () => { const r = await req('POST', '/work-orders', { token: adminTok, body: { branch_id: b1, production_items_embedded: [{ product_id: fgId, planned_qty: 20 }] } }); assert.equal(r.status, 201); woId = r.json.data.work_order_id; });
  await testApi('POST /material-issues -> 201', async () => { const r = await req('POST', '/material-issues', { token: adminTok, body: { branch_id: b1, work_order_id: woId, materials_embedded: [{ material_id: rmId, location_id: rmLoc1, issued_qty: 10 }] } }); assert.equal(r.status, 201); });
  await testApi('POST /production-entries -> 201', async () => { const r = await req('POST', '/production-entries', { token: adminTok, body: { branch_id: b1, work_order_id: woId, produced_qty: 20 } }); assert.equal(r.status, 201); peId = r.json.data.production_id; });
  await testApi('POST /qc-inspections (OUTBOUND) -> 201', async () => { const r = await req('POST', '/qc-inspections', { token: adminTok, body: { branch_id: b1, qc_type: 'OUTBOUND', production_id: peId, inspected_qty: 20, passed_qty: 18, rejected_qty: 2 } }); assert.equal(r.status, 201); outQcId = r.json.data.qc_id; });
  await testApi('POST /qc-inspections/:id/approve (OUTBOUND) -> 200', async () => { const r = await req('POST', '/qc-inspections/' + outQcId + '/approve', { token: adminTok, body: {} }); assert.equal(r.status, 200); });
  await testApi('POST /packaging excess blocked -> 409', async () => { const r = await req('POST', '/packaging', { token: adminTok, body: { branch_id: b1, production_id: peId, location_id: fgLoc, packed_qty: 20 } }); assert.equal(r.status, 409); });
  await testApi('POST /packaging valid -> 201', async () => { const r = await req('POST', '/packaging', { token: adminTok, body: { branch_id: b1, production_id: peId, location_id: fgLoc, packed_qty: 18 } }); assert.equal(r.status, 201); });

  // Sales -> Invoice (GST) -> Payment -> Return -> Financial Adjustment -> Dashboard
  await testApi('POST /sales-orders -> 201', async () => { const r = await req('POST', '/sales-orders', { token: adminTok, body: { branch_id: b1, customer_id: cusId, items_embedded: [{ product_id: fgId, ordered_qty: 10, unit_price: 100 }] } }); assert.equal(r.status, 201); soId = r.json.data.sales_order_id; });
  await testApi('POST /sales-orders/:id/confirm -> 200', async () => { const r = await req('POST', '/sales-orders/' + soId + '/confirm', { token: adminTok }); assert.equal(r.status, 200); });
  await testApi('POST /sales-invoices -> 201 (GST check)', async () => { const r = await req('POST', '/sales-invoices', { token: adminTok, body: { branch_id: b1, customer_id: cusId, sales_order_id: soId, post_immediately: true, items_embedded: [{ product_id: fgId, quantity: 10, unit_price: 100, gst_rate: 12 }] } }); assert.equal(r.status, 201); assert.equal(r.json.data.grand_total, 1120); invId = r.json.data.invoice_id; });
  await testApi('POST /payments -> 201', async () => { const r = await req('POST', '/payments', { token: adminTok, body: { branch_id: b1, payment_type: 'CUSTOMER_RECEIPT', customer_id: cusId, amount: 500, payment_mode: 'UPI', allocations_embedded: [{ document_type: 'SALES_INVOICE', document_id: invId, allocated_amount: 500 }] } }); assert.equal(r.status, 201); });
  await testApi('POST /returns -> 201', async () => { const r = await req('POST', '/returns', { token: adminTok, body: { branch_id: b1, return_type: 'SALES_RETURN', source_id: invId, reason: 'Damaged', items_embedded: [{ item_id: fgId, quantity: 2, unit_price: 100, location_id: fgLoc, qc_passed: true }] } }); assert.equal(r.status, 201); retId = r.json.data.return_id; });
  await testApi('POST /returns/:id/approve -> 200', async () => { const r = await req('POST', '/returns/' + retId + '/approve', { token: adminTok, body: {} }); assert.equal(r.status, 200); });
  await testApi('POST /financial-adjustments -> 201', async () => { const r = await req('POST', '/financial-adjustments', { token: adminTok, body: { branch_id: b1, adjustment_type: 'CUSTOMER_CREDIT', customer_id: cusId, reference_type: 'SALES_INVOICE', reference_id: invId, taxable_amount: 100, reason: 'Rebate' } }); assert.equal(r.status, 201); adjId = r.json.data.adjustment_id; });
  await testApi('POST /financial-adjustments/:id/post -> 200', async () => { const r = await req('POST', '/financial-adjustments/' + adjId + '/post', { token: adminTok }); assert.equal(r.status, 200); });
  await testApi('GET /customers/:id outstanding=320', async () => { const r = await req('GET', '/customers/' + cusId, { token: adminTok }); assert.equal(r.status, 200); assert.equal(r.json.data.balance.outstanding_balance, 320); });
  await testApi('GET /dashboard customer_outstanding=320', async () => { const r = await req('GET', '/dashboard?branch_id=' + b1, { token: adminTok }); assert.equal(r.status, 200); assert.equal(r.json.data.customer_outstanding, 320); });

  // Dispatch -> Delivery -> Reports -> Audit Logs -> Logout
  await testApi('POST /dispatches -> 201', async () => { const r = await req('POST', '/dispatches', { token: adminTok, body: { branch_id: b1, customer_id: cusId, vehicle_number: 'MH12ZZ1111', driver_name: 'Ram', driver_phone: '9000000001', invoice_references_embedded: [{ invoice_id: invId }] } }); assert.equal(r.status, 201); dspId = r.json.data.dispatch_id; });
  await testApi('POST /deliveries -> 201', async () => { const r = await req('POST', '/deliveries', { token: adminTok, body: { branch_id: b1, dispatch_id: dspId, delivery_address: 'Pune', receiver_name: 'Sam', receiver_phone: '9000000002', delivery_status: 'PENDING' } }); assert.equal(r.status, 201); delId = r.json.data.delivery_id; });
  await testApi('PATCH /deliveries/:id/status -> 200', async () => { const r = await req('PATCH', '/deliveries/' + delId + '/status', { token: adminTok, body: { delivery_status: 'DELIVERED' } }); assert.equal(r.status, 200); });
  await testApi('GET /reports/sales -> 200', async () => { const r = await req('GET', '/reports/sales?branch_id=' + b1, { token: adminTok }); assert.equal(r.status, 200); });
  await testApi('GET /audit-logs -> 200', async () => { const r = await req('GET', '/audit-logs', { token: adminTok }); assert.equal(r.status, 200); assert.ok(r.json.data.pagination.total >= 10); });
  await testApi('POST /auth/logout -> 200', async () => { const r = await req('POST', '/auth/logout'); assert.equal(r.status, 200); });

  console.log('SUMMARY: TOTAL=' + (passed + failed) + ' PASSED=' + passed + ' FAILED=' + failed);
  if (failed > 0) process.exitCode = 1;
} finally {
  for (const M of Object.values(mongoose.models)) {
    if (M.schema.path('tenant_id')) {
      await M.deleteMany({ tenant_id: { $in: [t1, t2] } });
    }
  }
  await Plan.deleteOne({ plan_id: pid });
  await new Promise((r) => server.close(r));
  await disconnectDatabase();
  console.log('CLEANUP_DONE');
}
