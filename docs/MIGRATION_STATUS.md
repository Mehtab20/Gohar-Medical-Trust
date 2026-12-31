# Migration status

Convex → Supabase PostgreSQL + NestJS. Last updated: 30 December 2026 (Session 15).

## 1. Rules

1. Convex stays deployed until its replacement module passes acceptance.
2. No new feature is added to Convex.
3. Nothing is deleted in Convex, and no Convex data is dropped, before the
   owner confirms whether production data exists.
4. A module counts as migrated only when: the API exists, the frontend uses it,
   automated tests pass, authorization is tested, and the workflow is accepted.

## 2. Blocks to clear before data migration

| Block | Needed from the owner |
|-------|----------------------|
| Unknown whether `https://ardent-elk-440.convex.cloud` holds real patient data | Confirm "real data" or "demo only" |
| Supabase project and region | Create the project (Asia region) or authorise creation |
| Where the API will run | Container host or server, so cookies and CORS can be set |
| Live Supabase credentials | Project URL, anon key, JWT issuer, service role key |
| Missing roles in the old system | Confirmed: `ward_warden` and `inventory_manager` added in the new catalogue |

## 3. What Convex contains (verified)

| Item | Count |
|------|-------|
| Query and mutation functions | 140 |
| Actions | 0 |
| Scheduled functions, crons | 0 |
| HTTP endpoints | 0 |
| File storage calls | 0 |
| Tables | 22 |
| Indexes | 58 |
| Frontend files importing Convex | 42 |
| `useQuery` / `useMutation` calls | 107 / 46 |

No action, cron, HTTP or storage code exists, so nothing of that kind needs a
NestJS equivalent. Two small periodic jobs may be needed later; `pg_cron` covers them.

## 4. Module order and state

| # | Module | API | Frontend switched | Tests | State |
|---|--------|-----|-------------------|-------|-------|
| 0 | Foundation: config, health, logging, errors | Yes | n/a | 6 e2e | Complete |
| 1 | Users, roles, permissions, audit | Schema + guards + audit API + user administration endpoints + cookie session (`/auth/session`, `/auth/refresh`) | Admin users screen, sign-in page, app guard, sidebar and topbar (REST + TanStack Query) | 21 frontend unit tests, 43 API unit tests, 16 DB checks | API complete; REST session and admin users frontend integrated; live run pending |
| 2 | Departments and rooms | Yes | Departments and Rooms & Beds screens (REST + TanStack Query) | 16 frontend unit tests, build and typecheck only | **API implemented and frontend switched; not exercised on a live database** |
| 3 | Patients | Yes (list, search, create, update, status, archive) | List, register, edit and detail (REST + TanStack Query); admission page now REST | 17 API unit tests, 15 frontend unit tests, API and DB checks | Implemented and built; authenticated browser check pending |
| 4 | Appointments | No | No | — | **Next** |
| 5 | Medical records | No | No | — | Pending (patient chart Medical tab still Convex) |
| 6 | ADT | Yes (`/adt/*` overview, admissions, detail, patient history, beds, admit, transfer, discharge) | Ward Overview, Admit Patient, patient chart Admission tab, sidebar Wards (ADT) | 6 ADT unit tests, rolled-back DB smoke (RLS, double-booking), API auth 401, frontend build | Implemented, tested, built; signed-in browser check pending |
| 7 | Laboratory | No | No | — | Pending |
| 8 | Radiology | No | No | — | Pending |
| 9 | Pharmacy | No | No | — | Pending |
| 10 | Billing and payments | No | No | — | Pending |
| 11 | Inventory | No | No | — | Pending |
| 12 | Staff and HR | No | No | — | Pending |
| 13 | Reports and settings | Settings API and screen yes (`/settings`, `system_settings`); Reports no | Hospital Settings screen REST; Reports pending | Build + 401 checks | Settings implemented; Reports pending |
| 14 | Remove Convex | No | No | — | Pending, blocked until all modules migrate |

## 5. Data migration approach (not started)

1. Snapshot the Convex export and store it read-only.
2. Map `users.email` to Supabase Auth users; create the auth identity, then link
   `users.auth_user_id`.
3. Insert rows in dependency order: users → roles → departments → rooms →
   patients → appointments → medical records → orders → billing → inventory →
   staff → HR.
4. Carry `legacy_convex_id` on every migrated row.
5. Reconcile: row counts per table, money sums per invoice, status
   distributions, and spot checks with IDs the hospital provides.
6. Keep Convex read-only for one full acceptance cycle before shutdown.

Financial amounts move as decimal strings, never as JavaScript floats.

## 6. Frontend plan (not started)

42 files import Convex. The conversion per module:

1. Add the endpoint to `src/lib/api` with a typed contract.
2. Replace `useQuery(api.x.y)` with `useQuery({ queryKey, queryFn })`.
3. Replace `useMutation` with `useMutation` plus cache invalidation.
4. Replace optimistic UI where the old behaviour relied on Convex reactivity.
5. Add Vitest and React Testing Library coverage for the changed screens.

The visual design and routing stay as they are.

## 7. Next actions

1. Engineering (next): migrate Appointments end to end — table, migration, RLS,
   REST API with conflict checks and available slots, typed client, list/new/
   detail screens, and the patient chart Appointments tab.
2. Engineering: authenticated browser check of Admin Overview, Hospital
   Settings, Audit Log, ADT and patient Admission tab with a real session.
3. Engineering: add route-level permission cards/guards and frontend client
   tests for `audit`, `admin` and `adt`.
4. Engineering: continue Medical Records, Laboratory, Radiology, Pharmacy,
   Billing, Inventory, Staff + HR, Reports, then remove Convex.
5. Owner: data migration decisions in section 2 remain open; no Convex data was
   touched or dropped.
