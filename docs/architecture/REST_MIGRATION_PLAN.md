# Convex → REST migration plan (remaining screens)

Date: 29 December 2026
Companion: `docs/architecture/CODE_REVIEW_SESSION_12.md`

## 1. Rules for every module

1. Keep the existing look, layout and routes.
2. Add or confirm the PostgreSQL table, migration, indexes and RLS policies
   before the screen calls the API.
3. Add REST endpoints with `@RequirePermissions`, validation and an audit entry
   for writes. Business queries use `withRlsContext(actor.id, …)`.
4. Add a typed client in `src/lib/api` and replace Convex `useQuery` /
   `useMutation` with TanStack Query. Add loading, empty, error and permission
   states.
5. Do not add new features to Convex. Keep Convex deployed until the module is
   accepted.
6. A module is complete only when API tests, frontend build/tests, an
   authenticated browser check and a sign-out/401 check pass.
7. Update `docs/MIGRATION_STATUS.md`, a session file and `WORK_LOG.md`.

## 2. Shared foundations (started)

- **Done — Error boundary:** `src/components/error-boundary.tsx` wraps the app
  root in `main.tsx` and the routed page in `AppShell` (keyed by pathname).
  A render error now shows a recoverable card, not a blank page.
- **Pending — Route permission guard:** `RequireAuth` checks authentication
  only. Add a `RequirePermission` wrapper for protected modules when the next
  module is migrated.
- **Pending — Frontend refresh lock:** coalesce concurrent 401 refresh calls
  (finding M2 in Session 12).
- **Pending — Legacy route banner:** until each screen moves, legacy routes can
  still crash. The error boundary catches them; avoid linking users to a broken
  screen.

## 3. Order (smallest high-use module first)

The order uses three inputs: existing REST data already available, size of the
change, and daily use by hospital staff.

| Order | Module | Pages / lines | Why this position | Backend work needed |
|-------|--------|---------------|-------------------|---------------------|
| Done | Admin · Audit Log | 1 / 86 | Smallest page and REST audit log already existed | Added `/audit-logs/stats`; list/stats now use RLS context |
| Done | Admin · Overview | 1 / 74 | Tiny, high-use landing page for administrators | Added `GET /admin/overview`; staff count is `—` until Staff module |
| Done | Admin · Settings | 1 / 174 | One form, table `system_settings` and permission `system.settings.manage` already exist | Added `GET /settings`, `POST /settings/ensure`, `PUT /settings` with validation and audit |
| Done | ADT | `adt/index`, `patients/admit`, patient Admission tab | Small clinical module; rooms and patients are already REST | Done — beds, admissions, movements, partial unique indexes, RLS, REST and screens |
| 1 | Appointments | 3 / 584 | Core high-use scheduling | Appointment table/status history, conflict checks, permissions `appointments.*` |
| 5 | Medical Records | 3 / 961 plus patient detail tabs | High-use clinical record | Records table with confidentiality flag, permissions `medical_records.*`; remove Convex tabs from `patients/[patientId]` |
| 6 | Laboratory | 3 / 1034 | Daily orders and results | Order/result tables, permissions `laboratory.*` |
| 7 | Radiology | 3 / 628 | Daily imaging orders | Order/report tables, permissions `radiology.*` |
| 8 | Pharmacy | 3 / 680 | Daily prescriptions and dispensing | Prescription/stock tables, permissions `pharmacy.*` |
| 9 | Billing | 3 / 868 | Money-critical; use `numeric(12,2)` and string amounts | Invoice, line item, payment tables; `billing.*` |
| 10 | Inventory | 3 / 780 | Stock control | Item, supplier, movement tables; `inventory.*` |
| 11 | Staff + HR | 3 / 549 + 1 / 225 | Larger admin surface; staff count unblocks Admin Overview | Staff profile and HR tables; `staff.*`, `hr.*` |
| 12 | Reports | 1 / 289 | Depends on the clinical and billing tables | Reporting endpoints; `reports.*` |
| 13 | Remove Convex | `main.tsx`, `use-current-user.ts`, 34 files | Last step only | Remove `ConvexProvider`, hardcoded URL, `convex` dependency; update CI typecheck |

## 4. Immediate next session

1. Migrate **Appointments** end to end: `appointments` table with migration,
   indexes (doctor/date/status), overlap probe, RLS policies (`appointments.view`,
   `appointments.create`, `appointments.update`, `appointments.cancel`), REST
   endpoints (list by date/patient, detail, available slots, create, reschedule,
   status, cancel), typed client, the three appointment screens and the patient
   chart Appointments tab.
2. Add `RequirePermission` or per-route permission checks for protected modules.
3. Add frontend REST client tests for `audit`, `admin` and `adt`.
4. Continue Phase 3 Medical Records after Appointments.
