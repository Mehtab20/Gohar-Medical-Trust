# API contracts

Base path `/api/v1`. JSON in, JSON out. OpenAPI at `/api/v1/docs` in
development and test. Last updated: 26 December 2026.

Status key: **Implemented** = code exists and typechecks; **Tested** = covered by
the automated tests listed in `TESTING_STRATEGY.md`; **Not exercised** = no live
database or Supabase project was available.

## Error contract

```json
{
  "statusCode": 403,
  "code": "INSUFFICIENT_PERMISSIONS",
  "message": "Missing permission: departments.manage",
  "details": null,
  "requestId": "0f0c…",
  "timestamp": "2026-12-25T10:00:00.000Z",
  "path": "/api/v1/departments"
}
```

Stable codes: `AUTH_REQUIRED`, `AUTH_TOKEN_INVALID`, `ACCOUNT_NOT_PROVISIONED`,
`ACCOUNT_INACTIVE`, `FORBIDDEN`, `INSUFFICIENT_PERMISSIONS`, `NOT_FOUND`,
`DUPLICATE_VALUE`, `REFERENCE_CONFLICT`, `INTERNAL_ERROR`, plus module codes
such as `DEPARTMENT_CODE_TAKEN`, `ROOM_OCCUPIED`, `BREAK_GLASS_REASON_REQUIRED`.

User management adds `USER_EMAIL_TAKEN`, `USER_STAFF_NUMBER_TAKEN`,
`UNKNOWN_ROLE`, `UNKNOWN_DEPARTMENT`, `LAST_SUPER_ADMIN`,
`SUPER_ADMIN_REQUIRED`, `SELF_DEACTIVATION`, `SELF_ROLE_CHANGE`,
`AUTH_PROVISIONING_UNAVAILABLE` and `AUTH_PROVISIONING_FAILED`.

## Health

| Method | Path | Auth | Response |
|--------|------|------|----------|
| GET | `/health/live` | public | 200 `{ status, service, version, uptimeSeconds, timestamp }` |
| GET | `/health/ready` | public | 200 when the database answers, else 503 `{ checks: { database: "down" } }` |

## Authentication

| Method | Path | Auth | Body / notes |
|--------|------|------|--------------|
| POST | `/auth/session` | public | `{ accessToken, refreshToken, expiresIn? }` → 201, sets HttpOnly cookies. 403 when no internal user is linked, or the account is inactive |
| POST | `/auth/refresh` | public, refresh cookie | rotates both cookies → 200 `{ refreshed: true }`; 401 when the refresh token is rejected |
| DELETE | `/auth/session` | session | 204; revokes the refresh token and clears cookies |

## Identity and roles

| Method | Path | Permission | Notes |
|--------|------|------------|-------|
| GET | `/rbac/me` | session | `{ id, email, fullName, departmentId, roles, permissions, breakGlass }` |
| GET | `/rbac/permissions?module=` | `users.view` | the catalogue this deployment uses |
| GET | `/rbac/roles` | `users.view` | roles with permission and user counts |
| POST | `/rbac/cache/refresh` | `users.manage` | acknowledgement; permissions are read per request |

## Staff accounts

| Method | Path | Permission | Notes |
|--------|------|------------|-------|
| GET | `/users?search=&roleSlug=&isActive=&page=&pageSize=` | `users.view` | `{ items, total, page, pageSize }`; roles and department included |
| GET | `/users/:id` | `users.view` | 404 when archived |
| POST | `/users` | `users.manage` + `users.assign_roles` | `{ email, fullName, phone?, staffNumber?, departmentId?, roleSlugs, mfaRequired?, temporaryPassword? }`; creates the Supabase login first |
| PATCH | `/users/:id` | `users.manage` | `{ fullName?, phone?, staffNumber?, departmentId?, mfaRequired? }` |
| PUT | `/users/:id/roles` | `users.assign_roles` | `{ roleSlugs }`; replaces the whole set and is audited |
| POST | `/users/:id/deactivate` | `users.manage` | 200, idempotent; ends Supabase sessions (best effort) |
| POST | `/users/:id/reactivate` | `users.manage` | 200, idempotent |

Rules enforced in the service and in PostgreSQL:

- At least one active `super_admin` must remain. Deactivation, deletion and
  role removal all return 409 `LAST_SUPER_ADMIN`; a database trigger raises the
  same rule even for direct SQL.
- Only a `super_admin` can change a `super_admin` account or grant that role.
- You cannot change your own roles (`SELF_ROLE_CHANGE`) or deactivate yourself
  (`SELF_DEACTIVATION`).
- `temporaryPassword` is sent to Supabase Auth only. This API never stores,
  logs or audits it. Leave it empty so the person sets their own password.

## Departments

| Method | Path | Permission | Notes |
|--------|------|------------|-------|
| GET | `/departments?includeInactive=&search=` | `departments.view` | active first, then name; includes room and member counts |
| GET | `/departments/:id` | `departments.view` | 404 when archived |
| POST | `/departments` | `departments.manage` | `{ code, name, description?, headOfDepartmentId?, phone?, location?, isActive? }`; 409 on duplicate code |
| PATCH | `/departments/:id` | `departments.manage` | partial; audited with before/after |
| DELETE | `/departments/:id` | `departments.manage` | soft delete; 409 `DEPARTMENT_HAS_ROOMS` when active rooms remain |

`code` must match `^[A-Z0-9][A-Z0-9_-]*$` (2–20 characters). Validation errors
return 400 with a list of messages.

## Rooms

| Method | Path | Permission | Notes |
|--------|------|------------|-------|
| GET | `/rooms?departmentId=&status=&includeInactive=&page=&pageSize=` | `departments.view` | `{ items, page, pageSize, total }` |
| GET | `/rooms/stats?departmentId=` | `departments.view` | counts per status, capacity, occupancy rate |
| GET | `/rooms/:id` | `departments.view` | one room with department |
| POST | `/rooms` | `departments.manage` | `{ code, name, departmentId, type?, floor?, capacity?, dailyRate?, status? }` |
| PATCH | `/rooms/:id` | `departments.manage` | 422 `CAPACITY_BELOW_OCCUPANCY` |
| DELETE | `/rooms/:id` | `departments.manage` | soft delete; 409 `ROOM_OCCUPIED` when beds are in use |

`dailyRate` is a number in the request and a two-place string in the response,
so no cents are lost in JSON.

## Audit and break-glass

| Method | Path | Permission | Notes |
|--------|------|------------|-------|
| GET | `/audit-logs?limit=&cursor=&resourceType=` | `audit_logs.view` | newest first, cursor pagination, `nextCursor` |
| POST | `/break-glass/:grantId/review` | `break_glass.review` | closes a grant; 409 when already reviewed |

## Not built yet

Patients, appointments, medical records, ADT, laboratory, radiology, pharmacy,
billing, inventory, staff, HR, reports and settings endpoints. Each arrives with
its module and follows the departments contract: DTO validation, permission
decorator, transaction with RLS context, audit row inside the transaction.

## Verification

- `/health/live`, `/health/ready`, 401 paths, malformed and unsigned tokens and
  DTO validation are covered by `test/app.e2e-spec.ts` and pass.
- Departments, rooms and staff account handlers typecheck and build. They have
  **not** been called against a live PostgreSQL database, so their SQL behaviour
  is unproven in this environment. The first run must be on a database created
  by `prisma migrate deploy`.
- The staff account security rules (super admin protection, self change, role
  catalogue) are unit tested, and the row rules are checked against a real
  PostgreSQL engine by `npm run db:verify`.
