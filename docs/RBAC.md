# Authorization (RBAC)

Four layers, all enforced on the server. Last updated: 25 December 2026.

## 1. Layers

| Layer | Location | Stops |
|-------|----------|-------|
| 1. Authentication | `AuthenticationGuard` | anonymous requests, invalid or expired tokens, unprovisioned accounts |
| 2. Permission | `PermissionsGuard` + `@RequirePermissions` | a route the caller has no permission for |
| 3. Service rules | services | business constraints, department scope, state-dependent actions |
| 4. Row Level Security | PostgreSQL policies | a missing `where` clause returning other rows |

Hiding a button in the frontend is a usability choice, not a control.

## 2. Permission catalogue

`src/modules/rbac/permissions.catalog.ts` is the single source of truth. Keys
use `<module>.<action>`, for example `patients.view`, `billing.refund`,
`system.settings.manage`. The seed writes the same list to the database, so the
catalogue cannot drift.

Implemented modules: patients, appointments, medical_records, adt, laboratory,
radiology, pharmacy, billing, inventory, staff, hr, reports, users,
departments, system, audit_logs, break_glass.

## 3. Roles (12, seeded)

| Slug | Rank | Notes |
|------|------|-------|
| `super_admin` | 100 | every permission |
| `admin` | 90 | hospital operations, no platform configuration |
| `doctor` | 70 | full clinical, no billing changes, may request break-glass |
| `nurse` | 60 | ward care, vitals, dispensing, no refunds |
| `ward_warden` | 55 | bed allocation only |
| `radiologist` | 55 | imaging and reports |
| `inventory_manager` | 55 | stock and suppliers |
| `receptionist` | 50 | registration, appointments, front-desk payments |
| `pharmacist` | 50 | dispensing and pharmacy stock |
| `hr` | 50 | staff, rota, attendance |
| `billing_staff` | 45 | invoices, payments, refunds, insurance |
| `lab_technician` | 45 | samples and result entry, no verification |

`ward_warden` and `inventory_manager` are new roles that the hospital asked for
and the Convex prototype lacked.

## 4. Resolution rules

`resolveEffectivePermissions` (pure function, unit tested):

1. Union of the permissions of all the user's roles.
2. An active user-level `DENY` removes the key, even when a role grants it.
3. An active user-level `ALLOW` adds the key.
4. An override with `expires_at` in the past is ignored.
5. An empty result means no access.

Wildcards: `module.*` and `*` are matched by `permissionMatches`. Only
`super_admin` receives `*`, through the seed.

Permissions are resolved from the database on every request. There is no
in-process cache to invalidate, so a revoked role applies immediately. If load
requires a cache, it must be keyed by user and invalidated on role change;
until then the simpler design wins.

## 5. Route usage

```ts
@Get()
@RequirePermissions("departments.view")
list() { ... }
```

A route without `@RequirePermissions` still requires a session. Only `@Public()`
routes skip authentication: `/health/live`, `/health/ready`,
`/auth/session`, `/auth/refresh`.

## 6. Break-glass (emergency access)

Scenario: an unconscious patient arrives and the on-call doctor needs a record
outside their normal scope.

- Route opt-in: `@BreakGlassEligible("medical_records.view")`.
- The caller sends `x-break-glass-reason` with at least 10 characters.
- A `break_glass_grants` row is created for `BREAK_GLASS_MINUTES` (5–480).
- An `audit_logs` row is written in the same transaction, flagged
  `is_break_glass`, with the justification.
- Administrators are notified through a log hook; a mail/pager integration is Pending.
- `POST /api/v1/break-glass/:grantId/review` closes the grant (`break_glass.review`).

Verified by unit tests for the guard path. The review endpoint has not been
exercised against a live database.

## 7. Department scope

Layer 3 scope checks are **Pending**, because the clinical tables do not exist
yet. When patients and admissions arrive, a service check will compare
`user.departmentId` with the record's department, and RLS will mirror it.

## 8. Test coverage

| Test | Status |
|------|--------|
| Role union | Passes |
| Default deny with no role | Passes |
| DENY beats role grant | Passes |
| DENY beats ALLOW, either order | Passes (a bug here was found and fixed by this test) |
| Expired override ignored | Passes |
| Module and global wildcard | Passes |
| Guard: missing permission → 403 | Passes |
| Guard: anonymous → 401 | Passes |
| Guard: break-glass eligible with reason → grant created | Passes |
| Guard: break-glass on a non-eligible route → 403 | Passes |
| RLS: cross-user and cross-permission visibility | Passes on PGlite (`npm run db:verify`) |
| RLS: same checks on a real Supabase database | **Pending** |
