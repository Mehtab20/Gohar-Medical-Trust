# Session 11 — Patients API fix and blank dashboard fix (29 December 2026)

Status: **Implemented** and **Verified** for the tested paths.

## 1. Part 1 — Patients API

### Root cause

`GET /api/v1/patients` returned 500 with:
`The column patients.chronicConditions does not exist in the current database.`

- The live PostgreSQL `patients` table has the column `chronic_conditions`
  (snake case). Checked with a read-only query on `information_schema.columns`.
- All five migrations are applied. Migration
  `20261226000002_patients` creates `chronic_conditions`.
- The Prisma model field `chronicConditions` had no `@map` annotation. Prisma
  therefore queried `patients."chronicConditions"`.

### Check of all Patient fields

Every other Patient field already has a correct `@map` or a name that matches
the database column (`phone`, `email`, `allergies`, `notes`, `gender`,
`status`). Only `chronicConditions` was wrong.

### Change

- `apps/api/prisma/schema.prisma`: added `@map("chronic_conditions")` to
  `Patient.chronicConditions`.
- No migration was created because the database column already exists and is
  correct.
- Ran `npx prisma generate` and `cd apps/api && npm run build`.
- Restarted the API process.

## 2. Part 2 — Blank dashboard

### Root cause

`src/pages/dashboard/index.tsx` still called four legacy Convex queries:
`useCurrentUser`, `getOperationalReport`, `getBillingStats` and
`listAuditLogs`. The app now authenticates through the REST API, so the Convex
client has no Convex identity and those queries fail. Convex `useQuery` throws
query errors during render. The app has no error boundary, so React unmounts
the whole tree and leaves `#root` empty. The sign-in page worked because it
does not call Convex.

### Change

- `src/pages/dashboard/index.tsx`:
  - removed all Convex hooks and imports;
  - greeting now uses `useIdentity().fullName` from the REST session;
  - "Total patients" uses `GET /api/v1/patients?page=1&pageSize=1` through
    TanStack Query (only when the account has `patients.view`);
  - "Recent activity" uses `GET /api/v1/audit-logs?limit=8` (only when the
    account has `audit_logs.view`);
  - cards for modules without REST endpoints show `—` and `Not connected yet`
    instead of fake numbers.
- Added `src/lib/api/audit.ts` with the typed audit list call.
- Layout, sidebar, topbar and routes did not change.

## 3. Part 3 — Verification

All checks used the live API on port 8080 and the Vite app in the full browser
with a Super Admin session. No record was created or changed.

| Test | Result | Status |
|------|--------|--------|
| Prisma schema validate and client generate | Pass | Verified |
| API build | Pass | Verified |
| Direct Prisma `patient.findMany` (read-only) | Pass, 0 rows | Verified |
| `GET /api/v1/rbac/me` with session | 200, `super_admin`, 53 permissions | Verified |
| `GET /api/v1/users` | 200, 1 account | Verified |
| `GET /api/v1/departments` | 200, 0 rows | Verified |
| `GET /api/v1/rooms` | 200, 0 rows | Verified |
| `GET /api/v1/patients` | 200, 0 rows | Verified |
| Dashboard after reload | Renders: heading, 6 cards, quick actions, recent activity with 2 audit rows | Verified |
| Browser console after reload | No errors | Verified |
| Page reload persistence | Session and dashboard stayed after reload | Verified |
| Sign-out button in UI | Clicked. `/rbac/me` and all four endpoints then returned 401 | Verified |
| `/dashboard` without session | Redirects to `/auth?returnTo=%2Fdashboard`; no dashboard content | Verified |
| API patient unit tests | 17 of 17 pass | Verified |
| Frontend production build | Pass | Verified |
| Frontend unit tests | 54 of 56 pass; 2 fail in `src/lib/api/auth.test.ts` | See note |

Note: the 2 frontend test failures are in `auth.test.ts`, which expects empty
Supabase environment values. Vitest loads the populated `.env.local`, so the
sign-in config check sees configured values. These files were not changed in
this session.

## 4. Remaining blockers

1. Dashboard cards for appointments, bed occupancy, lab and billing show `—`
   because those modules have no REST endpoints or tables yet.
2. Other legacy pages still call Convex (appointments, billing, lab and so on).
   They can fail the same way when opened until they move to REST. An app-level
   error boundary is not added yet.
3. The session cookie is still not `Secure` in the local environment.
4. The two `auth.test.ts` failures need the test setup to isolate environment
   values from `.env.local`.
