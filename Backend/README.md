# Paper Plate Manufacturing ERP — Backend API

Complete multi-tenant, RBAC-protected Node.js + Express + MongoDB Atlas (Mongoose) backend using JavaScript ES Modules, strictly implementing the **approved 27-collection ERD**.

## Architecture

- **Strict 27-Collection ERD:** No extra collections, no `ROLE`/`PERMISSION` collections, no `EXPENSE` module, and no `location_id` on `ROLL`.
- **Layer-based structure under `src/`:** `config/`, `controllers/`, `middleware/`, `models/`, `rbac/`, `routes/`, `services/`, `utils/`, `validations/`.
- **Centralized RBAC in code** (`src/rbac/roles.js`, `src/rbac/permissions.js`, `src/rbac/rolePermissions.js`) with 10 system roles and `module:action` permissions.
- **ACID MongoDB Transactions** (`src/utils/dbTransaction.js`) for GRN/roll creation, QC stock posting, material issues, packaging, stock transfers, payments, returns, and adjustments.
- **MongoDB Atlas DNS Fallback** in `src/config/database.js` automatically retries SRV lookup with public DNS (`8.8.8.8`, `1.1.1.1`) if Windows/ISP DNS refuses `_mongodb._tcp` queries.

## Approved 27 Collections

**Foundation (5):**
1. `plans` (`Plan`)
2. `subscriptions` (`Subscription`)
3. `tenants` (`Tenant`)
4. `branches` (`Branch`)
5. `users` (`User` — with `role_assignments_embedded`)

**Business Modules (22):**
6. `customers` (`Customer`)
7. `suppliers` (`Supplier`)
8. `raw_materials` (`RawMaterial`)
9. `finished_goods` (`FinishedGood` — with `BOM_embedded`)
10. `purchase_orders` (`PurchaseOrder` — with `items_embedded`)
11. `grns` (`Grn` — with `received_items_embedded`)
12. `qc_inspections` (`QcInspection`)
13. `rolls` (`Roll` — no `location_id`; location derived from `stock_ledgers`)
14. `stock_locations` (`StockLocation`)
15. `stock_ledgers` (`StockLedger` — immutable transaction ledger)
16. `sales_orders` (`SalesOrder` — with `items_embedded`)
17. `work_orders` (`WorkOrder` — with `production_items_embedded` & `BOM_snapshot_embedded`)
18. `material_issues` (`MaterialIssue` — with `materials_embedded`)
19. `production_entries` (`ProductionEntry`)
20. `packagings` (`Packaging`)
21. `sales_invoices` (`SalesInvoice` — with `items_embedded`)
22. `payments` (`Payment` — with `allocations_embedded`)
23. `vehicle_dispatches` (`VehicleDispatch` — with `invoice_references_embedded`)
24. `delivery_registers` (`DeliveryRegister`)
25. `audit_logs` (`AuditLog` — server-side immutable log)
26. `returns` (`Return` — with `items_embedded`)
27. `financial_adjustments` (`FinancialAdjustment`)

## Setup & Commands

```bash
cd Backend
npm install
cp .env.example .env   # Configure MONGODB_URI, JWT_SECRET, FRONTEND_URL
npm run seed           # Seeds base plans + optional dev demo tenant
npm run dev            # Development server (nodemon)
npm start              # Production server
```

### Environment Variables
- `PORT` (default `5000`)
- `NODE_ENV` (`development` | `test` | `production`)
- `MONGODB_URI` (MongoDB Atlas URI)
- `JWT_SECRET` (minimum 32 characters)
- `JWT_EXPIRES_IN` (default `1d`)
- `FRONTEND_URL` (comma-separated allowed origins)
- `SEED_DEMO_DATA` (`true` | `false`, ignored in production)
- `SEED_ADMIN_PASSWORD` (required if `SEED_DEMO_DATA=true`)

## Key Business Workflows

- **Purchase → GRN → Inbound QC → Raw Material / Roll Stock:** Receiving via GRN creates rolls with `PENDING_QC` status and does **not** make stock available until inbound QC approves it and posts `IN` entries to `stock_ledgers`.
- **Work Order → Material Issue → Production Entry → Outbound QC → Packaging → Finished Goods Stock:** Work orders snapshot `BOM_embedded` at creation time. Material issues deduct raw material/roll stock (`PRODUCTION_CONSUMPTION`). Production entries trigger outbound QC. Packaging posts only QC-passed finished goods into saleable inventory (`PRODUCTION_OUTPUT`).
- **Sales Order → Sales Invoice (GST):** Automatically calculates CGST/SGST (intra-state) or IGST (inter-state) using GSTIN state codes or explicit `is_inter_state`.
- **Payments, Returns & Financial Adjustments:** Enforce tenant/branch/party ownership, validate outstanding balances (including posted invoice/GRN-linked `financial_adjustments`), prevent over-allocation/over-returning, block cancellation of invoices with active payments/returns, prevent duplicate return stock postings, and update roll balances on roll-based purchase returns.
- **Record-Level Branch Isolation:** Centralized `src/utils/branchScope.js` (`applyBranchFilter`, `assertBranchAccess`) automatically restricts list APIs, reports, dashboard KPIs, and `/:id` read/update/approve/cancel operations to `req.auth.accessible_branch_ids` for branch-scoped users, even when `branch_id` is omitted.

## API Routes (`/api/v1`)

- **Health:** `GET /health`
- **Auth:** `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`
- **Tenants:** `GET /tenants/me`, `PUT /tenants/me`
- **Users:** `POST /users`, `GET /users`, `GET /users/:id`, `PUT /users/:id`, `PATCH /users/:id/status`, `POST /users/:id/assign-role`
- **Branches:** `POST /branches`, `GET /branches`, `GET /branches/:id`, `PUT /branches/:id`, `PATCH /branches/:id/status`
- **Master Data:**
  - `/customers` (`POST`, `GET`, `GET /:id`, `GET /:id/history`, `PUT /:id`, `PATCH /:id/status`)
  - `/suppliers` (`POST`, `GET`, `GET /:id`, `GET /:id/history`, `PUT /:id`, `PATCH /:id/status`)
  - `/raw-materials` (`POST`, `GET`, `GET /:id`, `PUT /:id`)
  - `/finished-goods` (`POST`, `GET`, `GET /:id`, `PUT /:id`, `POST /:id/bom`, `DELETE /:id/bom/:materialId`)
- **Inventory & Roll Traceability:**
  - `/stock-locations` (`POST`, `GET`, `PUT /:id`)
  - `GET /inventory/summary`, `GET /stock-ledger`, `POST /inventory/transfer`, `POST /inventory/adjust`
  - `GET /rolls`, `GET /rolls/:id`
- **Purchase & GRN:**
  - `/purchase-orders` (`POST`, `GET`, `GET /:id`, `PUT /:id`, `POST /:id/approve`, `POST /:id/cancel`)
  - `/grns` (`POST`, `GET`, `GET /:id`)
- **Quality Control:**
  - `/qc-inspections` (`POST`, `GET`, `POST /:id/approve`)
- **Production:**
  - `/work-orders` (`POST`, `GET`, `GET /:id`)
  - `POST /material-issues`
  - `/production-entries` (`POST`, `GET`)
  - `/packaging` (`POST`, `GET`)
- **Sales:**
  - `/sales-orders` (`POST`, `GET`, `GET /:id`, `POST /:id/confirm`, `POST /:id/cancel`)
  - `/sales-invoices` (`POST`, `GET`, `GET /:id`, `POST /:id/post`, `POST /:id/cancel`)
- **Finance (Payments, Returns, Adjustments):**
  - `/payments` (`POST`, `GET`, `POST /:id/cancel`)
  - `/returns` (`POST`, `GET`, `POST /:id/approve`)
  - `/financial-adjustments` (`POST`, `GET`, `POST /:id/post`, `POST /:id/cancel`)
- **Dispatch & Delivery:**
  - `/dispatches` (`POST`, `GET`)
  - `/deliveries` (`POST`, `GET`, `PATCH /:id/status`)
- **Dashboard, Reports & Audit Logs:**
  - `GET /dashboard`
  - `GET /reports/:type` (`purchases`, `sales`, `qc`, `production`, `returns`, `payments`, `adjustments`, `deliveries`)
  - `GET /audit-logs`
