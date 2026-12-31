# Session 13 — Error boundary and first Convex screen move (29 December 2026)

Status: **Implemented** and **Built**. Browser check of the migrated screen is
**Pending** until a Super Admin signs in again.

## 1. Plan

Added `docs/architecture/REST_MIGRATION_PLAN.md`. Order: Audit Log (done this
session), Admin Overview, Admin Settings, ADT, Appointments, Medical Records,
Laboratory, Radiology, Pharmacy, Billing, Inventory, Staff/HR, Reports, then
remove Convex.

## 2. Error boundary

- New `src/components/error-boundary.tsx`: class component that catches render
  errors (for example a query hook that throws), shows a card with "Try again"
  and "Reload page", and keeps the sidebar usable.
- `src/components/layout/app-shell.tsx`: wraps `<Outlet />` in the boundary,
  keyed by `location.pathname`, so navigating to another page resets it.
- `src/main.tsx`: wraps `<App />` in a root boundary so a render error outside
  the shell also shows a card.

## 3. Admin Audit Log moved to REST

Module chosen: smallest remaining Convex page (86 lines) and the REST audit log
endpoint already existed.

### Backend

- `apps/api/src/modules/audit/audit.service.ts`
  - `list(actor, input)` now runs inside `withRlsContext(actor.id, …)`.
  - Added `stats(actor)` returning total, today (UTC day), creates
    (`*.create`), deletes (`*.delete` / `*.archive`), also inside RLS context.
- `apps/api/src/modules/audit/audit.controller.ts`
  - `GET /api/v1/audit-logs` passes the current user to the service.
  - Added `GET /api/v1/audit-logs/stats` with `audit_logs.view`.
  - Added `@MaxLength(80)` to `resourceType`.
- No migration and no data change.

### Frontend

- `src/lib/api/audit.ts`: added `listAuditLogs(params)`, `getAuditLogStats()`
  and types; `listRecentAuditLogs` uses the same client.
- `src/pages/admin/audit-log.tsx`: removed Convex imports. Uses TanStack Query
  for `GET /audit-logs?limit=200` and `GET /audit-logs/stats`. Keeps the same
  cards, filter, table and empty state. Added permission check
  (`audit_logs.view`), loading, error with retry, and record ID fallback.
  `DataTable` rows map REST `id` to `_id`.

## 4. Checks run

| Check | Result |
|-------|--------|
| API build (`npm run build`) | Pass |
| API audit unit tests (`npx jest src/modules/audit`) | 3 of 3 pass |
| API restart + `/health/ready` | 200 |
| `GET /api/v1/audit-logs` and `/audit-logs/stats` without session | 401 |
| Frontend production build | Pass |
| Typecheck of changed frontend files | No errors |
| ESLint of changed files | Pass |
| Frontend live page after sign-in | Pending (no session in browser) |

## 5. Files changed

- `src/components/error-boundary.tsx` (new)
- `src/components/layout/app-shell.tsx`
- `src/main.tsx`
- `src/lib/api/audit.ts`
- `src/pages/admin/audit-log.tsx`
- `apps/api/src/modules/audit/audit.service.ts`
- `apps/api/src/modules/audit/audit.controller.ts`
- `docs/architecture/REST_MIGRATION_PLAN.md` (new)
- `docs/sessions/SESSION_13.md`, `docs/WORK_LOG.md`

## 6. Next

1. Sign in as Super Admin and open `/admin/audit-log`: check cards, filter,
   table and browser console, then reload.
2. Add a route-level permission guard.
3. Move Admin Overview next (one small page), then Admin Settings.
