# Session 14 — Admin Overview and Hospital Settings moved to REST (29 December 2026)

Goal: continue the Convex → REST migration, after the user confirmed that the
Audit Log screen works. The user asked for every remaining Convex module to be
migrated, with no new Convex work.

## What changed

- **Admin · Overview**
  - API: `GET /api/v1/admin/overview` in `apps/api/src/modules/admin/`.
    Uses `users.view` and `withRlsContext`. Counts users, active users,
    active departments, rooms and beds, with a role split from `user_roles`.
  - Staff profiles return `null` and show `—` on the screen until the Staff
    module exists. The screen does not show a made-up zero.
  - Frontend: `getAdminOverview` in `src/lib/api/admin.ts`; `admin/index.tsx`
    now uses TanStack Query with permission, error, loading and retry states.
- **Admin · Settings**
  - API: `GET /api/v1/settings`, `POST /api/v1/settings/ensure`,
    `PUT /api/v1/settings` in `apps/api/src/modules/settings/`.
    Uses `system.settings.manage` and `withRlsContext`. Reads and writes the
    JSON value `hospital.settings` in the existing `system_settings` table.
    Validation matches the old page: hospital name required, tax 0–100,
    slot length at least 5 minutes. Writes an audit entry in the same
    transaction.
  - Frontend: `getSettings`, `ensureDefaultSettings`, `updateSettings` in
    `src/lib/api/admin.ts`; `admin/settings.tsx` now uses TanStack Query and a
    mutation, with permission, loading, error, empty and retry states. Design
    and fields are unchanged.

No migration or data change was made. No Convex files were edited.

## Checks

| Check | Result |
|-------|--------|
| API build | Pass |
| API audit unit tests | 3 of 3 pass |
| API health after restart | 200 |
| New endpoints without session | 401 (`GET` and `PUT` settings, `POST settings/ensure`, `GET admin/overview`) |
| Frontend build | Pass |
| Authenticated browser check of Overview and Settings | Not run; needs the signed-in Browser panel |

## Remaining order

ADT → Appointments → Medical Records (plus patient detail tabs) → Laboratory →
Radiology → Pharmacy → Billing → Inventory → Staff + HR → Reports → remove
Convex. Each module needs its own table, migration, RLS policy, REST endpoints,
typed client and screen rewrite.
