# Paper Plate Manufacturing ERP — Backend Foundation

Modular, multi-tenant, RBAC-protected Node.js + Express + MongoDB (Mongoose) backend using JavaScript ES Modules.

## Architecture Highlights

- **Strict ERD compliance (5 foundation collections only):** `plans`, `subscriptions`, `tenants`, `branches`, `users`.
- **No separate ROLE or PERMISSION collections.** Role assignments are stored in `users.role_assignments_embedded`.
- **Centralized RBAC in code** (`src/rbac/roles.js`, `src/rbac/permissions.js`, `src/rbac/rolePermissions.js`).
- **Tenant & Branch isolation** enforced via `authenticate`, `tenantAccess`, `branchAccess`, and `authorizePermission` middleware.
- **Security:** `helmet`, env-configured `cors`, rate limiting (global + strict login limiter), `bcryptjs` password hashing, JWT (header Bearer + HttpOnly cookie), Zod request validation, MongoDB operator-key sanitization, and centralized error handling.

## Project Structure

```
Backend/
├── src/
│   ├── config/
│   │   ├── database.js
│   │   └── env.js
│   ├── controllers/
│   │   ├── auth.controller.js
│   │   ├── branch.controller.js
│   │   ├── tenant.controller.js
│   │   └── user.controller.js
│   ├── middleware/
│   │   ├── authenticate.js
│   │   ├── authorizePermission.js
│   │   ├── branchAccess.js
│   │   ├── errorHandler.js
│   │   ├── notFound.js
│   │   ├── tenantAccess.js
│   │   └── validateRequest.js
│   ├── models/
│   │   ├── Branch.model.js
│   │   ├── Plan.model.js
│   │   ├── Subscription.model.js
│   │   ├── Tenant.model.js
│   │   └── User.model.js
│   ├── rbac/
│   │   ├── permissions.js
│   │   ├── rolePermissions.js
│   │   ├── roles.js
│   │   └── seedRbac.js
│   ├── routes/
│   │   ├── auth.routes.js
│   │   ├── branch.routes.js
│   │   ├── index.js
│   │   ├── tenant.routes.js
│   │   └── user.routes.js
│   ├── services/
│   │   ├── auth.service.js
│   │   ├── branch.service.js
│   │   ├── tenant.service.js
│   │   └── user.service.js
│   ├── utils/
│   │   ├── ApiError.js
│   │   ├── ApiResponse.js
│   │   ├── asyncHandler.js
│   │   └── generateId.js
│   ├── validations/
│   │   ├── auth.validation.js
│   │   └── user.validation.js
│   ├── app.js
│   └── server.js
├── .env
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## Setup & Installation

1. **Install dependencies:**
   ```bash
   cd Backend
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your MongoDB Atlas URI, a strong `JWT_SECRET` (at least 32 characters), and `FRONTEND_URL`.
   ```bash
   cp .env.example .env
   ```

   Required variables:
   - `PORT` (default `5000`)
   - `NODE_ENV` (`development` | `test` | `production`)
   - `MONGODB_URI`
   - `JWT_SECRET` (minimum 32 characters)
   - `JWT_EXPIRES_IN` (default `1d`)
   - `FRONTEND_URL` (comma-separated allowed origins)

3. **Run RBAC / Plan / Optional Demo Seed:**
   Base subscription plans (`PLAN_STARTER`, `PLAN_GROWTH`, `PLAN_ENTERPRISE`) are seeded idempotently. Demo tenant, branch, and `TENANT_ADMIN` user are only seeded when **all** of the following are true:
   - `NODE_ENV` is not `production`
   - `SEED_DEMO_DATA=true`
   - `SEED_ADMIN_PASSWORD` is provided in `.env` (min 8 chars)

   ```bash
   npm run seed
   ```

4. **Start the server:**
   ```bash
   # Development (with nodemon)
   npm run dev

   # Production
   npm start
   ```

## Authentication Flow

1. Client calls `POST /api/v1/auth/login` with `email`, `password`, and `tenant_id` (or `tenant_email`).
2. Server verifies active tenant, active user within that tenant, and `bcrypt` password hash.
3. Server signs a JWT (`HS256`) containing `sub`, `user_id`, and `tenant_id`.
4. Server sets an `HttpOnly` cookie (`access_token`) **and** returns the token + sanitized user session, tenant summary, accessible branches, and computed effective permissions.
5. Protected routes accept `Authorization: Bearer <token>` or the `access_token` cookie. `authenticate` re-verifies tenant and user status in MongoDB and computes permissions on the backend. Frontend-supplied `tenant_id`, `user_id`, roles, or permissions are never trusted.

## RBAC Overview

System roles defined in `src/rbac/roles.js`:
- `TENANT_ADMIN` — all permissions across all branches in the tenant.
- `BRANCH_MANAGER` — operational permissions scoped to assigned branches.
- `PURCHASE_MANAGER` — suppliers, purchase orders, inventory view, reports.
- `INVENTORY_MANAGER` — inventory view/adjust, PO/production read, reports.
- `PRODUCTION_MANAGER` — production create/read/update, inventory view, reports.
- `QC_MANAGER` — QC inspect/approve, production/inventory read, reports.
- `SALES_MANAGER` — customers, sales orders, invoices, returns, reports.
- `ACCOUNTANT` — invoices, payments, financial adjustments, reports.
- `DISPATCH_MANAGER` — dispatch create/read/update, sales/invoice/inventory read, reports.
- `STAFF` — zero default permissions; only explicitly assigned permissions apply.

Permissions follow the `module:action` convention (e.g., `users:create`, `branches:manage`, `inventory:adjust`).

## API Endpoints

### Health
- `GET /api/v1/health`

### Auth
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me` *(authenticated)*
- `POST /api/v1/auth/change-password` *(authenticated)*

### Tenants
- `GET /api/v1/tenants/me` *(authenticated)*
- `PUT /api/v1/tenants/me` *(requires `settings:manage`)*

### Users *(all require authentication + tenant isolation)*
- `POST /api/v1/users` *(requires `users:create`)*
- `GET /api/v1/users` *(requires `users:read`)*
- `GET /api/v1/users/:id` *(requires `users:read`)*
- `PUT /api/v1/users/:id` *(requires `users:update`)*
- `PATCH /api/v1/users/:id/status` *(requires `users:update`)*
- `POST /api/v1/users/:id/assign-role` *(requires `users:assign_role`)*

### Branches *(all require authentication + tenant isolation)*
- `POST /api/v1/branches` *(requires `branches:manage`, enforces subscription `branch_limit`)*
- `GET /api/v1/branches` *(lists all tenant branches for admin, or assigned branches only)*
- `GET /api/v1/branches/:id` *(enforces `branchAccess`)*
- `PUT /api/v1/branches/:id` *(requires `branches:manage` + `branchAccess`)*
- `PATCH /api/v1/branches/:id/status` *(requires `branches:manage` + `branchAccess`; enforces `branch_limit` on re-activation)*

## Example Requests & Responses

### Login
`POST /api/v1/auth/login`
```json
{
  "tenant_email": "admin@demo-paper.local",
  "email": "admin@demo-paper.local",
  "password": "YourStrongPassword123!"
}
```

Response (`200 OK`):
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Login successful.",
  "data": {
    "token": "<jwt>",
    "user": {
      "user_id": "USR_...",
      "tenant_id": "TNT_...",
      "name": "Tenant Administrator",
      "email": "admin@demo-paper.local",
      "status": "ACTIVE",
      "is_tenant_admin": true,
      "role_assignments_embedded": [
        {
          "role_id": "ROLE_TENANT_ADMIN",
          "role_name": "TENANT_ADMIN",
          "branch_id": null,
          "branch_scope": "ALL",
          "assigned_permissions": []
        }
      ]
    },
    "tenant": {
      "tenant_id": "TNT_...",
      "business_name": "Demo Paper Products Pvt Ltd",
      "email": "admin@demo-paper.local",
      "status": "ACTIVE"
    },
    "accessible_branches": [],
    "permissions": ["branches:manage", "dashboard:view", "..."]
  }
}
```

### Assign Role
`POST /api/v1/users/USR_123/assign-role`
```json
{
  "role_name": "STAFF",
  "branch_id": "BRN_456",
  "branch_scope": "ASSIGNED",
  "assigned_permissions": ["inventory:view", "production:read"]
}
```

### Standard Error Response
```json
{
  "success": false,
  "statusCode": 403,
  "message": "Forbidden: missing required permission (users:create)."
}
```
