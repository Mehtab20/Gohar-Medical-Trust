# Work log

This file records every step of the work on the Hospital Information Management
System (HIMS). Add one new entry at the end after each work session. Do not
delete old entries.

From Session 4 onward, each session has its own file under `docs/sessions/`.
This file keeps a short entry and a link to that file.

Status words used: **Implemented**, **Tested**, **Verified**, **Blocked**,
**Pending**.

---

## Session 1 — 25 December 2026

Goal: move from the Convex prototype to Supabase PostgreSQL + Prisma + NestJS.
Milestone 1 (database, authentication, RBAC, audit foundation) and Milestone 2
(departments and rooms API) were built.

### 1. Repository discovery

- Read the existing React app at the repository root. It uses Vite, Convex and
  Tailwind. No REST client layer exists yet.
- Counted the Convex backend: 140 query/mutation functions, 22 tables,
  58 indexes, 0 actions, 0 crons, 0 HTTP endpoints, 0 storage calls.
- Counted 42 frontend files that import Convex (107 `useQuery`, 46 `useMutation`).
- Decision: keep the React app at the root. Do not move it to `apps/web` now,
  because that would break working screens. The new backend is self-contained in
  `apps/api`.
- Decision: `packages/contracts`, `packages/ui`, `portal` and `public-site` are
  deferred to later milestones.

### 2. Backend scaffold (`apps/api`)

Created:

- `package.json`, `package-lock.json`
- `tsconfig.json`, `tsconfig.scripts.json`, `nest-cli.json`
- `eslint.config.mjs`, `.prettierrc`
- `jest.config.js`, `test/jest-e2e.json`
- `.env.example`, `.gitignore`
- `README` section and `AI_CONTEXT.md` update at the root

### 3. Configuration and common layer

- `src/config/env.validation.ts`: Zod schema plus production hardening checks.
- `src/config/configuration.ts`, `src/config/config.module.ts`.
- `src/common/errors/app.exception.ts`, `all-exceptions.filter.ts`.
- `src/common/request-context.service.ts` (AsyncLocalStorage) and
  `request-context.interceptor.ts` (request ID, user ID, log fields).
- `src/common/json-logger.service.ts`: structured JSON logs.
- Decorators: `Public`, `RequirePermissions`, `BreakGlassEligible`,
  `CurrentUser`, plus the `AuthenticatedUser` type.

### 4. Database layer

- `src/database/prisma.service.ts`: lazy connect, `ping()`, `withRlsContext()`.
  RLS identity is set inside one Prisma interactive transaction with
  `SET LOCAL ROLE gmt_app` and `set_config('app.user_id', …, true)`.
- `prisma/schema.prisma`: 11 tables — `users`, `roles`, `permissions`,
  `role_permissions`, `user_roles`, `user_permission_overrides`, `departments`,
  `rooms`, `audit_logs`, `break_glass_grants`, `system_settings`.
- Money columns are `numeric(12,2)`. No floats. `jsonb` only where needed.
- `prisma/migrations/20261225000001_init/migration.sql` (297 lines): DDL
  generated with `prisma migrate diff`.
- `prisma/migrations/20261225000002_rls_and_integrity/migration.sql`
  (330 lines), handwritten: RLS helper functions, one policy per command, audit
  triggers, integrity constraints, `updated_at` triggers, and the `gmt_app`
  role with grants.
- `prisma/seed.ts`: idempotent seed. It imports the permission catalogue.
- `scripts/verify-database.mjs`: applies both migrations to an embedded
  PostgreSQL (PGlite) and asserts 12 rules. Run with `npm run db:verify`.

### 5. Authentication

- `token-verifier.service.ts`: verifies Supabase JWT against JWKS. Algorithm
  allow-list. HS256 only when a secret is set.
- `supabase-auth.client.ts`: refresh and revoke calls to Supabase Auth.
- `auth.service.ts`: sets HTTP-only cookies and rotates tokens. No token is
  stored in `localStorage`.
- `auth.controller.ts`: `POST /api/v1/auth/session`, `DELETE /api/v1/auth/session`,
  `POST /api/v1/auth/refresh`.
- `authentication.guard.ts`: global guard. `@Public()` routes skip it.
- Pinned `jose` to `^5.10.0`, because version 6 is ESM-only and broke Jest.

### 6. RBAC

- `permissions.catalog.ts`: one source of truth — 53 permissions and 12 roles.
  Two new roles were added: `ward_warden` and `inventory_manager`.
- `permission-resolution.ts`: DENY overrides ALLOW in any order, plus wildcard
  matching.
- `rbac.service.ts`: `loadIdentity`, `resolvePermissions`, `listRoles`,
  `findActiveBreakGlass`.
- `permissions.guard.ts`: checks permissions from the database, never from the
  client.
- `rbac.controller.ts`: `/rbac/me`, `/rbac/permissions`, `/rbac/roles`,
  `/rbac/cache/refresh`.

### 7. Audit and break-glass

- `audit.service.ts`: append-only writes, field sanitising, `toJson`, cursor
  list. Audit rows are written inside the same transaction as the change.
- `break-glass.service.ts`: time-limited emergency grant with a written
  justification. Every use is audited.
- Controllers for audit log listing and break-glass grant/revoke.

### 8. Departments and rooms (Milestone 2)

- DTOs with class-validator/Zod-style checks, services using transactions with
  audit inside the transaction, controllers, module wiring.
- Permissions checked per endpoint. Read and write permissions are separate.

### 9. Application shell

- `health` module: `/health/live` and `/health/ready`.
- `app.module.ts`, `main.ts`: helmet, CORS with credentials, `/api/v1` prefix,
  Swagger in development only, graceful shutdown.

### 10. Platform files

- `docker-compose.yml`: PostgreSQL 16 for local development.
- `.github/workflows/ci.yml`: API job with a PostgreSQL service, plus a web job.
- `docs/`: `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `AUTHENTICATION.md`,
  `RBAC.md`, `API_CONTRACTS.md`, `SECURITY.md`, `MIGRATION_STATUS.md`,
  `TESTING_STRATEGY.md`. All written to match the real code.

### 11. Checks run in this session

| Check | Command | Result |
|-------|---------|--------|
| Typecheck (source) | `npm run typecheck` | Pass |
| Typecheck (Prisma seed) | `tsc -p tsconfig.scripts.json` | Pass |
| Lint | `npm run lint` | Pass |
| Format | `npm run format:check` | Pass |
| Unit tests | `npm test` | 28 of 28 pass |
| End-to-end tests | `npm run test:e2e` | 6 of 6 pass |
| Database and RLS checks | `npm run db:verify` | 12 of 12 pass |
| Build | `npm run build` | Pass |
| Live smoke test | `node dist/main.js` | `/health/live` 200, `/health/ready` 503 (no database), `/api/v1/departments` 401 `AUTH_REQUIRED` |

### 12. Bugs found by tests and fixed

1. ALLOW re-added a permission key that a DENY had removed. Fixed in
   `permission-resolution.ts`.
2. `FOR ALL` policies also granted `SELECT`, so a write permission implied read
   access. Fixed: one policy per command.
3. SQL syntax error in `CREATE ROLE gmt_app`. Correct keywords are `NOCREATEDB`
   and `NOCREATEROLE`.

### 13. Not verified in this session

- No Supabase project and no credentials were available. The sign-in flow,
  token refresh and cookie handling were never run against a real project.
- No live PostgreSQL server was available. PGlite was the only SQL engine, so
  the RLS policies are proven there and not yet on Supabase.
- The departments and rooms endpoints typecheck and build, but no request was
  sent to them against a real database.
- The frontend still uses Convex. No screen uses the new API yet.

### 14. Open risks

- No rate limiting and no CSRF token yet.
- Multi-factor authentication (MFA) is not enforced.
- No database guard against removing the last super admin.
- Unknown whether the Convex deployment holds real patient data.

### 15. Next actions

1. Owner: create the Supabase project and save the credentials as project
   secrets. Answer the open questions in `MIGRATION_PLAN.md` section 18.
2. Run `prisma migrate deploy`, the seed and the database checks against the
   real database. Then test one sign-in.
3. Add user management endpoints: create, deactivate, assign roles, with
   last-super-admin protection.
4. Move the departments and rooms screens to the REST API with TanStack Query.

---

## Session 2 — 26 December 2026

- Created this work log (`docs/WORK_LOG.md`) at the owner's request, so every
  step of the work is written down in the repository.
- No code changed in this session.

---

## Session 3 — 26 December 2026

Goal: finish the highest-priority open item — user administration endpoints
(create, deactivate, assign roles) with last-super-admin protection.

### 1. What was built

Backend module `apps/api/src/modules/users`:

| File | Content |
|------|---------|
| `dto/user.dto.ts` | Create, update and set-roles DTOs with validation |
| `user-admin-guards.ts` | Pure rules: super admin protection, self role change, self deactivation, last super admin, unknown roles |
| `users.service.ts` | List, find, create, update, replace roles, deactivate, reactivate; audit inside the transaction; RLS context on every query |
| `users.controller.ts` | Seven REST routes under `/api/v1/users` |
| `users.module.ts` | Module wiring |
| `src/modules/auth/supabase-admin.client.ts` | Supabase Auth admin API: create login, link existing login, delete login, end sessions, find by e-mail |

Other changes:

- `app.module.ts` registers `UsersModule`.
- `auth.module.ts` provides and exports `SupabaseAdminClient`.
- New migration `20261226000001_user_management_guards`:
  - role assignments visible to `users.view` (before, the administration list
    showed accounts with no roles);
  - database trigger that blocks deactivating, deleting or de-roling the last
    active super admin;
  - trigger that blocks deleting a system role.

### 2. Decisions

- A user administrator needs `users.manage` **and** `users.assign_roles` to
  create an account, because creation writes both tables.
- Creating an account provisions the Supabase login first. If the database
  write fails, the new login is deleted again so no orphan identity remains.
  If the e-mail already has a login, that login is linked instead.
- `temporaryPassword` is optional and goes to Supabase only. The API never
  stores, logs or audits it. Without a password the person needs the reset flow.
- Role replacement replaces the whole set, is audited with before/after slugs,
  and blocks self changes.
- Deactivation ends Supabase refresh sessions (best effort) and is idempotent.

### 3. Bug found and fixed during this session

The first version of the database trigger let a hard `DELETE` of the last super
admin pass. Cause: the row was already gone when the cascade to `user_roles`
fired, so the trigger read the user as "not active" and did nothing. The check
now counts the remaining active super admins without the target user, and reads
`OLD` state per command. The failing check now passes.

### 4. Checks run in this session

| Check | Command | Result |
|-------|---------|--------|
| Typecheck | `npm run typecheck` | Pass |
| Lint | `npm run lint` | Pass |
| Format | `npm run format:check` | Pass |
| Unit tests | `npm test` | **43 of 43 pass**, 6 suites (was 28) |
| End-to-end tests | `npm run test:e2e` | **6 of 6 pass** |
| Database and RLS checks | `npm run db:verify` | **16 of 16 pass** (was 12) |
| Build | `npm run build` | Pass |
| Route smoke test | `node dist/main.js` then `curl` | `/users`, `/users/:id` and `POST /users` answer 401 `AUTH_REQUIRED`, so the routes are registered; no protected call was possible without a database |

New database checks: a `users.view` holder sees role assignments of other
users; a user without `users.manage` cannot create a user; a user with
`users.manage` can; the last active super admin cannot lose the role, be
deactivated or be deleted.

### 5. Documentation updated

`docs/API_CONTRACTS.md` (staff account routes and error codes),
`docs/SECURITY.md` (new escalation rules, last-super-admin guard, remaining
risks), `docs/TESTING_STRATEGY.md` (new results), `docs/DATABASE_DESIGN.md`
(new migration), `docs/MIGRATION_STATUS.md` (module 1 state).

### 6. Not verified in this session

- No live PostgreSQL: the seven `/users` routes typecheck, build and boot, but
  no request reached them with a real database behind them.
- No Supabase project: login creation is tested only against a mocked `fetch`.
  No real Supabase login was created, linked or revoked.
- Unit and database tests prove the rules; they do not prove the HTTP workflow.
- The frontend still uses Convex. The admin users screen has not been switched.

### 7. Next actions

1. Owner: create the Supabase project and set `SUPABASE_SERVICE_ROLE_KEY`,
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` and the database URL as project secrets.
2. Run `prisma migrate deploy`, `npm run db:seed` and the database checks on the
   real database. Then create one user through `POST /api/v1/users`.
3. Switch the admin users screen to the REST API with TanStack Query.
4. Connect SMTP so an invited user can set a password.

---

## Session 4 — 26 December 2026

Full record: [`docs/sessions/SESSION_4.md`](./sessions/SESSION_4.md)

Goal: connect the Admin Users screen to the NestJS REST API. Replace Convex
with TanStack Query and authenticated REST calls.

### 1. What changed

- Added `src/lib/api/http.ts` (cookie session, JSON, one API error type),
  `src/lib/api/users.ts` (typed user and role calls),
  `src/lib/api/query-client.ts` and `src/lib/validation/users.ts`.
- Added `QueryClientProvider` in `src/main.tsx` and the `/api` development
  proxy in `vite.config.ts`.
- Rebuilt `src/pages/admin/users.tsx` on `GET /rbac/me`, `GET /rbac/roles`,
  `GET /users` and the user mutations. Added server-side search, pagination,
  permission-based actions, loading, empty and error states.
- Added `src/components/admin/user-edit-dialog.tsx` for profile edits,
  multi-role assignment, MFA policy, validation and a busy state.
- Kept the existing cards, table, buttons and form styles.

### 2. Tests and checks

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test` | **17 of 17 pass**, 3 files |
| Production build | `npm run build` | Pass |
| Typecheck of changed files | `npx tsc --noEmit` then filter changed paths | No errors in changed paths |
| Full repository typecheck | `npx tsc --noEmit` | **Fail**: 156 log lines in older, unchanged pages |
| Root lint | `npm run lint` | **Blocked**: no root `eslint.config.*` |
| Lint of changed files | `npx eslint --config apps/api/eslint.config.mjs src/lib/api src/lib/validation src/components/admin src/pages/admin/users.tsx` | Pass |

Two test setup bugs were fixed: Vitest collected the API Jest tests, and the
first dialog and page imported the error helper from the wrong module.

### 3. Not verified

- No live API session, database or Supabase project. No REST user call reached
  the running API.
- The screen was not viewed in a browser. The existing Convex `RequireAuth`
  guard still protects the route and has no configured provider.
- Full typecheck and root lint remain blocked by older repository files. They
  were not changed here.

### 4. Next actions

1. Run the API against the real database and create the REST session.
2. Test the Admin Users workflow in the browser.
3. Move the auth guard to REST, or add a temporary session bridge.
4. Switch departments and rooms with the same pattern.

---

## Session 5 — 26 December 2026

Full record: [`docs/sessions/SESSION_5.md`](./sessions/SESSION_5.md)

Goal: move the Departments and Rooms & Beds screens from Convex to the REST
API with TanStack Query.

### 1. What changed

- Added `src/lib/api/departments.ts` with typed department, room and room
  statistics calls.
- Added `src/lib/validation/departments.ts` with form checks and payload
  mappers. Codes are trimmed and set to upper case.
- Rebuilt `src/pages/admin/departments.tsx` and `src/pages/admin/rooms.tsx` on
  TanStack Query, with permission-based actions and loading, error and empty
  states. Both keep the old cards, forms and badges.
- Fixed a small behaviour bug: editing a department always sent
  `isActive: true`, so an archived department became active again.

### 2. Tests and checks

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test` | **33 of 33 pass**, 5 files (16 new) |
| Production build | `npm run build` | Pass |
| Typecheck of changed files | `npx tsc --noEmit` then filter changed paths | No errors in the changed paths |
| Lint of changed files | `npx eslint --config apps/api/eslint.config.mjs …` | Pass |

### 3. Not verified

- No live API, database or Supabase project, so no request reached the API.
- The screens were not viewed in a browser. The Convex auth guard still blocks
  the routes.
- Full repository typecheck and root lint still fail on older files.

### 4. Next actions

1. Create the Supabase project, run the migrations and the seed.
2. Test both workflows with a real session.
3. Move the auth guard to the REST session.
4. Switch the patients module next.

---

## Session 6 — REST session and sign-in (26 December 2026)

Full record: [`docs/sessions/SESSION_6.md`](./sessions/SESSION_6.md)

Goal: move the frontend authentication from Convex to the REST session.

### 1. What changed

- Added `src/lib/api/auth.ts`. Sign-in checks the password with Supabase Auth,
  then sends the token pair to `POST /auth/session`. Sign-out calls
  `DELETE /auth/session`. No token goes to browser storage.
- Rewrote `src/providers/auth-provider.tsx` on TanStack Query with
  `GET /rbac/me`. It gives the account, its roles and its permissions.
- Rebuilt `src/pages/auth/index.tsx` as a working sign-in form with checks,
  loading, errors and a notice when the site has no Supabase settings.
- The sidebar and the topbar now use the REST account. The sidebar filters by
  API permissions, so the new roles see the right items. The topbar has a
  sign-out button.
- Added 4 unit tests in `src/lib/api/auth.test.ts`.

### 2. Tests and checks

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test` | **37 of 37 pass**, 6 files (4 new) |
| Production build | `npm run build` | Pass |
| Typecheck of changed files | `npx tsc --noEmit` then filter changed paths | No errors in the changed paths |
| Lint of changed files | `npx eslint --config apps/api/eslint.config.mjs …` | Pass |

### 3. Seen in the browser

- `/auth` shows the form and the "no sign-in settings" notice. The Sign In
  button is disabled, as it should be without Supabase settings.
- `/admin/users` without a session redirects to
  `/auth?returnTo=%2Fadmin%2Fusers`. The REST guard now does this, not Convex.

### 4. Not verified

- No successful sign-in. No Supabase project, API process or database exists in
  this sandbox.
- The cookie refresh is not wired yet.
- Screens that still use Convex keep their own Convex session.

### 5. Next actions

1. Owner: create the Supabase project and save the site and API secrets.
2. Test a real sign-in, sign-out and page reload.
3. Add the cookie refresh call, then switch the patients module.

---

## Session 7 — Patients API (26 December 2026)

Full record: [`docs/sessions/SESSION_7.md`](./sessions/SESSION_7.md)

Goal: build the REST module for patients.

### 1. What changed

- Added the `Patient` model, the two enums and a migration with checks, indexes
  and RLS policies (`patients.view`, `.create`, `.update`, `.delete`).
- Added `PatientsModule`: list with search and pagination, one patient, create,
  update, status change and soft delete. Every write appends an audit row.
- The MRN keeps the old `GMT-YYYY-XXXXX` format and retries on a clash.
- Added 17 unit tests and 3 database checks.

### 2. Checks

| Check | Command | Result |
|-------|---------|--------|
| Prisma schema | `npx prisma validate` | Valid |
| API typecheck | `npm run typecheck` | Pass |
| API unit tests | `npx jest` | **60 of 60 pass**, 9 suites |
| API lint | `npx eslint src/modules/patients src/app.module.ts` | Pass |
| Database checks | `npm run db:verify` | **19 of 19 pass** on PGlite |

### 3. Not verified

- No request reached the API; no API process or live database exists here.
- No HTTP-level test for the patient endpoints.
- The patient screens still use Convex.

### 4. Next actions

1. Switch the patient screens to the REST API.
2. Carry `legacy_convex_id` during the data migration.

---

## Session 8 — Patient screens on the REST API (27 December 2026)

Full record: [`docs/sessions/SESSION_8.md`](./sessions/SESSION_8.md)

Goal: switch the patient screens from Convex to the patients REST API.

### 1. What changed

- Added `src/lib/api/patients.ts` (list, one, create, update, status, archive)
  and `src/lib/validation/patients.ts` (form checks and payload builder).
- Rebuilt the list, register, edit and detail pages on TanStack Query with
  permission gating and loading, error and empty states.
- The detail page keeps the Admission and Medical History tabs on the old
  Convex row through `legacyConvexId`. A patient made in the new system shows a
  short notice instead.
- The API now returns `legacyConvexId`.
- Added 15 frontend unit tests.

### 2. Checks

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test` | **56 of 56 pass**, 8 files (15 new) |
| Production build | `npm run build` | Pass |
| Typecheck of changed files | `npx tsc --noEmit` then filter changed paths | No errors in the changed paths |
| Lint of changed files | `npx eslint --config apps/api/eslint.config.mjs …` | Pass |
| API typecheck | `cd apps/api && npm run typecheck` | Pass |
| API patient tests | `npx jest src/modules/patients` | 17 of 17 pass |

### 3. Not verified

- No live API and no database, so no patient workflow ran against a server and
  no screen was viewed with data.
- `admit.tsx` still uses Convex. It moves with the ADT module.
- The appointments and billing tabs have no REST endpoint yet.

### 4. Next actions

1. Run the patient screens against the live API.
2. Move `admit.tsx` with the ADT module.
3. Build the appointments API next.

---

## Session 9 — Live Supabase stack and environment verification (29 December 2026)

Full record: [`docs/sessions/SESSION_9.md`](./sessions/SESSION_9.md)

Goal: run the API and frontend against the real Supabase project and verify the
saved environment configuration.

### 1. What happened

- Live database: PostgreSQL 17.12, `prisma migrate deploy` applied the four
  existing migrations plus one new grant migration for `SET ROLE gmt_app`.
- Seed completed with 53 permissions, 12 roles, 197 role-permission links,
  4 system settings and 1 super admin. The seed uses upserts only.
- Environment checked without printing values: `SUPABASE_URL` and
  `VITE_SUPABASE_URL` are base project URLs, `VITE_SUPABASE_ANON_KEY` is set,
  `DB_RLS_ROLE` equals `gmt_app`, and `SUPABASE_SERVICE_ROLE_KEY` is set.
- API and Vite were restarted at 22:56 with the latest saved environment.
  Both process environments match the saved values.

### 2. Checks

| Check | Result |
|-------|--------|
| `GET /api/v1/health/live` | 200, `status: ok` |
| `GET /api/v1/health/ready` | 200, `database: up` |
| Frontend on port 3000 | 200 |
| Preview host through Vite | 200 |
| Proxy to `/api/v1/rbac/me` without session | 401 `AUTH_REQUIRED` |
| API and Vite process environment | Matches saved values |

### 3. Not verified

- No sign-in, cookie and sign-out test after the restart.
- No protected endpoint with a valid session.
- The API reads `process.env` directly and does not load `.env.local`.

### 4. Next actions

1. Sign in again and confirm `/rbac/me` returns 200 with an HTTP-only cookie.
2. Test users, departments, rooms and patients endpoints with the session.

---

## Session 10 — Authenticated Super Admin browser test (29 December 2026)

Full record: [`docs/sessions/SESSION_10.md`](./sessions/SESSION_10.md)

Goal: test the Super Admin session in the browser.

### 1. Results

- Session cookie is HTTP-only: `document.cookie` is empty. Cookie is SameSite
  Lax, path `/`. It is not marked `Secure`.
- `GET /api/v1/rbac/me` returned 200: Super Administrator, role `super_admin`,
  53 permissions. Same result after a page reload.
- `/users` returned 200 (1 account), `/departments` 200 (0 rows), `/rooms` 200
  (0 rows). `/patients` returned 500.
- Sign-out (`DELETE /api/v1/auth/session`) returned 204. After it, `/rbac/me`
  and all four endpoints returned 401.

### 2. Failures

- `/patients` 500: Prisma queries `patients.chronicConditions` but the database
  column is `chronic_conditions`. The field `chronicConditions` in
  `schema.prisma` has no `@map("chronic_conditions")`.
- Authenticated dashboard page was blank in the browser (empty React root),
  although `/rbac/me` returned 200. Cause not found.
- UI sign-out button was not clicked because the authenticated page was blank.

No data was changed and no test record was created.

---

## Session 11 — Patients API fix and blank dashboard fix (29 December 2026)

Full record: [`docs/sessions/SESSION_11.md`](./sessions/SESSION_11.md)

Goal: fix the `/patients` 500 error and the blank authenticated dashboard.

### 1. Root causes

- **Patients 500**: the Prisma field `chronicConditions` had no
  `@map("chronic_conditions")`, so Prisma queried a camelCase column that does
  not exist. The database column and migration are already correct.
- **Blank dashboard**: the dashboard called Convex queries while the app now
  uses the REST session. Convex `useQuery` throws on query error, and with no
  error boundary the React root unmounted.

### 2. Changes

- `apps/api/prisma/schema.prisma`: added `@map("chronic_conditions")`. Regenerated
  Prisma Client and rebuilt the API. No migration created.
- `src/pages/dashboard/index.tsx`: removed all Convex calls. Greeting uses REST
  identity. Patient total uses REST `/patients?page=1&pageSize=1`. Recent
  activity uses REST `/audit-logs?limit=8`. Cards without REST data show `—`.
- Added `src/lib/api/audit.ts`.

### 3. Verification

- Authenticated API: `/rbac/me`, `/users`, `/departments`, `/rooms`, `/patients`
  all returned 200.
- Dashboard rendered after reload with heading, cards, quick actions and 2
  recent audit rows. No console errors.
- UI sign-out returned 204; `/rbac/me` and all four endpoints then returned 401.
- `/dashboard` without a session redirected to `/auth?returnTo=%2Fdashboard`.
- API patient tests 17 of 17 pass. Frontend build passes. Frontend tests 54 of
  56 pass; 2 `auth.test.ts` tests fail because `.env.local` loads Supabase
  settings into the test run.

### 4. Remaining

- Dashboard cards for modules without REST endpoints stay as placeholders.
- Other Convex screens still need migration to REST or an error boundary.

---

## Session 12 — Architecture and code review (29 December 2026)

Full record: [`docs/architecture/CODE_REVIEW_SESSION_12.md`](./architecture/CODE_REVIEW_SESSION_12.md)

Goal: audit the sessions 1–11 implementation without changing code, migrations or data.

### 1. Scope

Read the API modules, Prisma schema and migrations, RLS policies, auth/cookie
code, RBAC guards, frontend API/auth/router code, Convex dependencies, tests
and CI workflow. Ran `npx tsc -b --noEmit` to check the web CI step. No code
was modified.

### 2. Key findings

- **High — RLS is opt-in:** departments/rooms reads, audit list, break-glass
  service and RBAC/auth lookups call Prisma directly as the owner connection.
  Only `withRlsContext` switches to `gmt_app`; those paths bypass RLS.
- **High — 34 files still use Convex:** legacy screens can crash with a blank
  page; `main.tsx` still mounts `ConvexProvider` with a hardcoded URL; no React
  error boundary.
- **High — Web CI fails:** `npx tsc -b --noEmit` exits 1 on unmigrated pages,
  root lint has no config, and web tests are not run in CI.
- **Medium:** logout is blocked when the access cookie is expired; refresh does
  not re-check account status and parallel refreshes can race; break-glass
  guard does not check `break_glass.request` (no route uses it yet); HS256
  verification errors become 500; no rate limiting; frontend treats API outage
  as signed-out; wildcard mismatch between API permission resolution and RLS;
  test coverage/env isolation gaps; `.env` setup mismatch; room stats UUID and
  cookie lifetime validation gaps.
- **Low:** Swagger outside production, CSRF reliance on SameSite=Lax, Prisma
  metadata in error details, PHI in audit before/after, eager bundle imports,
  stale README.

### 3. Confirmed strengths

- Patient schema mismatch was the only Prisma mapping gap; no other camelCase
  field lacks `@map`.
- Tokens stay in HTTP-only cookies; JWT claims/algorithms are checked; RBAC and
  last-super-admin guards are in place; audit is append-only; no env file is
  tracked or exposed to Vite except `VITE_*` values.

---

## Session 13 — Error boundary and first Convex screen move (29 December 2026)

Full record: [`docs/sessions/SESSION_13.md`](./sessions/SESSION_13.md)
Plan: [`docs/architecture/REST_MIGRATION_PLAN.md`](./architecture/REST_MIGRATION_PLAN.md)

Goal: add an error boundary and start moving remaining Convex screens to REST,
smallest high-use module first.

### 1. What changed

- Added `src/components/error-boundary.tsx`. Wrapped the routed page in
  `AppShell` (keyed by path) and `<App />` in `main.tsx`.
- Moved the **Admin Audit Log** screen off Convex to REST:
  - API: `GET /audit-logs` now uses `withRlsContext`; added
    `GET /audit-logs/stats` (total, today, creates, deletes) with
    `audit_logs.view`.
  - Frontend: `listAuditLogs` and `getAuditLogStats` in `src/lib/api/audit.ts`;
    page rebuilt on TanStack Query with permission, loading, error and empty
    states. Design and layout kept.
- Wrote the remaining module order in `docs/architecture/REST_MIGRATION_PLAN.md`.

### 2. Checks

| Check | Result |
|-------|--------|
| API build | Pass |
| API audit tests | 3 of 3 pass |
| API health | 200 after restart |
| Audit endpoints without session | 401 |
| Frontend build | Pass |
| Changed frontend typecheck and lint | Pass |
| Authenticated browser check of `/admin/audit-log` | Pending |

No migration or data change was made.

---

## Session 14 — Admin Overview and Hospital Settings moved to REST (29 December 2026)

Full record: [`docs/sessions/SESSION_14.md`](./sessions/SESSION_14.md)

- Added `GET /admin/overview` (RLS context, `users.view`) and moved
  `admin/index.tsx` to TanStack Query. Staff profiles show `—` until the
  Staff module exists.
- Added `GET /settings`, `POST /settings/ensure`, `PUT /settings`
  (`system.settings.manage`, validation, audit) backed by the existing
  `system_settings` table. Moved `admin/settings.tsx` to TanStack Query.
- Checks: API build pass,   audit tests 3/3, API health 200, new endpoints return 401 without session,
  frontend build pass. Authenticated browser check of the two screens is pending.
- Remaining migration order: ADT → Appointments → Medical Records → Laboratory
  → Radiology → Pharmacy → Billing → Inventory → Staff + HR → Reports → remove
  Convex.

---

## Session 15 — ADT implemented end to end (30 December 2026)

Full record: [`docs/sessions/SESSION_15.md`](./sessions/SESSION_15.md)
Module doc: [`docs/modules/adt.md`](./modules/adt.md)
Database doc: [`docs/database/adt.md`](./database/adt.md)

- Added migration `20261229000002_adt` (applied to live Supabase): `beds`,
  `admissions`, `admission_movements`, four enums, partial unique indexes
  against double bed/patient booking, check constraints, triggers and RLS
  policies (`adt.view`, `adt.admit`, `adt.transfer`, `adt.discharge` plus ADT
  read access to rooms, departments and staff names).
- Added `apps/api/src/modules/adt`: overview, list/filter admissions, detail
  with movement timeline, patient admission history, available beds, admit,
  transfer and discharge. All use `withRlsContext` and write audit rows in the
  same transaction. Bed claim is conditional; transfer/discharge lock the
  admission row with `SELECT … FOR UPDATE`.
- `RoomsService` now creates and keeps beds `B1..Bn` in step with room
  capacity.
- Added `src/lib/api/adt.ts` and rewrote `adt/index.tsx`,
  `patients/admit.tsx` and the patient chart Admission tab on TanStack Query
  and REST. Added Wards (ADT) to the sidebar (`adt.view`). Fixed admin settings
  PUT body JSON encoding.
- Checks: Prisma validate/generate pass; migration applied (6/6); API build
  pass; ADT unit tests 6/6 pass; rolled-back DB smoke confirmed RLS success,
  double-booking rejection (P2002) and zero rows for an unprivileged user;
  API health 200; ADT endpoints return 401 without session; frontend build
  pass. Signed-in browser check is pending (no session in this window).
- Environment restarted once during the session; `npm ci` plus Prisma generate
  restored dependencies. API and Vite restarted (API 8080, Vite 3000).
- Next task: Phase 2 Appointments (schema/migration/RLS, API with conflict
  checks and slots, typed client, three appointment screens and the patient
  chart Appointments tab).

## Session 17 — 2026-12-30 — Convex elimination, public website and marketing CMS
- Removed all active Convex imports (patient chart Medical/Billing tabs now REST, `use-current-user` uses REST identity, `main.tsx` uses TanStack Query only). Removed `convex` and `convex-helpers` from `package.json`, `@convex` alias from `vite.config.ts`, `VITE_CONVEX_URL` from `.env.example`. Legacy `convex/` folder kept as archive only; no app import.
- Frontend build passes (`npm run build`). API build passes (`npx nest build`). API jest: 11 suites / 75 tests pass.
- Added Prisma models `CmsPage`, `NewsArticle`, `Campaign`, `Lead` with enums; migration `20261230220000_marketing_cms` applied with RLS policies and `gmt_app` grants.
- Added `MarketingModule`: public `GET /public/site`, `POST /public/contact` (anonymous insert without RETURNING), protected `/marketing/{overview,pages,articles,campaigns,leads}` with audit trail. Added `marketing` role and `marketing.{view,manage,publish,leads}` permissions (catalog + DB seed).
- Added public website page at `/` and `/site`, marketing workspace at `/marketing`, sidebar entry and typed client `src/lib/api/marketing.ts`. Public site shows published pages/articles, active departments and doctors; contact form creates a lead.
- Smoke checks: `GET /public/site` 200, `POST /public/contact` 201 (reference returned), marketing + clinical endpoints return 401 without session.
- Not done / blocked: patient portal (no patient identity accounts exist; needs Supabase patient onboarding and patient-scoped RLS design), media library, content approval/scheduling workflow beyond draft/publish, analytics conversion reporting, procurement beyond suppliers and stock ledger, browser verification of signed-in flows (requires user sign-in).

## Session 18 — 2026-12-30 — Public endpoint hardening
- Added `PublicRateLimitGuard` + `@RateLimit` (`apps/api/src/common/public-rate-limit.guard.ts`): in-memory fixed window per client IP and route, `Retry-After` and `X-RateLimit-*` headers, 429 `RATE_LIMITED` error, expired entries swept. Applied to `PublicController`: `GET /public/site` 120/min, `POST /public/contact` 5 per 10 minutes per IP. Limit is per API process; use a shared store if the API runs multiple instances.
- Tightened `PublicContactDto`: `email` must be a valid email (max 160), `phone` digits/space/+/-/() only (5–30), existing max lengths kept (name 120, subject 160, message 2000). Live checks: 6th contact post in a window returns 429; 2100-char message returns 400; bad phone returns 400; other IP still allowed.
- Public site response now exposes no internal ids: departments `{name, description, location, phone}`, doctors `{fullName, department}`; CMS pages/articles only published items and public fields. No patient or clinical tables are read.
- Marketing role isolation: DB shows only `marketing.{leads,manage,publish,view}`. New spec `marketing-permissions.spec.ts` proves no clinical permission and `PermissionsGuard` returns 403 for a clinical endpoint. Live HTTP test with a marketing session was not run (no marketing login credentials).
- Checks: API build pass, frontend build pass, new specs 7/7 pass.

## Session 19 — 2026-12-30 — Live RLS check for marketing role
- Added `apps/api/scripts/verify-marketing-rls.mjs` (npm script `verify:marketing-rls` in `apps/api`). It opens one transaction, creates a throwaway user with the `marketing` role and a published + draft CMS page, switches to the API database role (`gmt_app`) with that user id, counts rows, then rolls everything back.
- Result: PASSED. The marketing user saw 0 rows in patients, appointments, admissions, medical_records, lab_orders, radiology_orders, prescriptions, invoices, payments, inventory_items, staff_profiles and audit_logs. Marketing saw its published page and draft (CMS work). Anonymous visitor saw the published page only, no draft, and 0 patients.

## Session 20 — 2026-12-31 — Procurement, notifications and media library
- No REST endpoints existed for procurement, notifications or media, so I added the database models, RLS policies, permissions and Nest modules, then wired the screens to them.
- Migration `20261230233000_procurement_notifications_media`: tables `purchase_orders`, `purchase_order_items`, `notifications`, `media_assets`, RLS enabled and forced, `gmt_app` grants.
- Permissions added to the catalogue and seeded: `procurement.view`, `procurement.manage`, `procurement.receive`, `notifications.send`. Admin and inventory_manager get procurement permissions; admin gets notifications.send. Seed now reports 61 permissions, 13 roles, 216 role-permission links.
- API: `ProcurementModule` (`/procurement/overview`, `/orders`, create/edit draft, order, cancel, receive into stock with stock-ledger entries); `NotificationsModule` (`/notifications`, unread count, mark read, read all, send); `MarketingModule` gained `/marketing/media` list/create/edit/delete with audit.
- Frontend: `/procurement` screen, `/notifications` screen (with send form for `notifications.send`), Marketing "media" tab, sidebar links, real unread badge on the topbar bell (replaced hardcoded 3), routes and permission maps.
- Checks: API build passes; frontend build passes; API started and mapped all new routes; unauthenticated calls to the new endpoints return 401; `npm run verify:marketing-rls` passes with the new tables added to the sensitive list.
- Not verified: signed-in browser use of the three screens (no credentials); purchase-order receive flow under a real signed-in user.

## Session 21 — 2026-12-31 — UI/UX design system overhaul
- Goal: raise the visual and interaction quality across every screen from the shared design system up, without changing API behaviour, data access, routes or permissions.
- Design tokens (`src/index.css`, `tailwind.config.ts`): refined emerald/teal brand palette, cooler neutrals, `0.75rem` radius, layered `shadow-card` / `shadow-card-hover` / `shadow-pop`, Inter-first font stack, slim scrollbars, focus ring tokens, `prefers-reduced-motion` support, new utilities (`.surface`, `.eyebrow`, `.grid-pattern`, `.animate-fade-up`, `.tabular-nums`).
- Shared primitives: `Button` (rounded-lg, ring offset focus, active press), `Card` (rounded-2xl, shadow-card), `Input` / `Textarea` / `NativeSelect` (h-10, hover border, primary ring), `Badge` (pill variants), `Skeleton` (shimmer). Data components: `StatCard` (KPI layout with tabular value and icon tile), `StatusBadge` (status dot), `app-states` (permission card, skeleton loading block, error card, empty block), `SearchInput`, `DataTable` (muted header, hover/focus rows, shimmer skeleton).
- Shell (`AppShell`, `Sidebar`, `Topbar`, new `nav-items.tsx`, new `command-palette.tsx`): grouped sidebar sections with labels, active rail indicator, brand block, collapse tooltips, bottom links (public website, settings); topbar with breadcrumb page title, `Ctrl/⌘K` page-search palette filtered by permissions, light/dark theme toggle, real unread bell, and user dropdown (profile, notifications, settings, public website, sign out); skip-to-content link; page fade-up transition.
- Screens redesigned: sign-in (split brand panel + form card), public website (sticky header with mobile menu, hero with stat card, services, departments, doctors, about, news, contact form, full footer; same public data only and same contact payload), dashboard (date chip, KPI grid, quick-action tiles, activity timeline with skeletons), notifications (All/Unread segmented filter, icon cards, controlled send form), 404 page, error boundary. Procurement and marketing filters/tabs converted to segmented pills and list cards polished. Raw form fields across all pages were normalised to the new input styles.
- Checks: `npm run build` passes. `npx tsc --noEmit` shows no errors in changed files (the two unused imports it reported were removed). Browser check in the preview (unauthenticated) with screenshots saved under `docs/screenshots/ui-overhaul/`: public website desktop and mobile, `/auth` desktop and mobile, 404 mobile. The console showed only the expected 401 from `/rbac/me` and `/auth/refresh` when signed out.
- Not verified: signed-in screens (dashboard, sidebar, topbar palette, notifications, procurement, marketing) were not viewed in a browser because no session is available to the agent. No API or database change was made in this session.

## Session 22 — 2026-12-31 — Appointments module (full workflow, scheduling and calendar)

Status labels: **Implemented**, **Automated-tested**, **Live-verified**, **Browser-verified**, **Pending**.

### 1. Audit findings (before coding)
- Existing appointments work from Session 16: `appointments` + `appointment_status_logs` tables (old statuses SCHEDULED/CONFIRMED/IN_PROGRESS/COMPLETED/CANCELLED/NO_SHOW), base RLS policies, `20261230190000_appointments_access` policies and partial unique index; `AppointmentsService`/controller/DTO with list, get, overview, options, available-slots, patient history, create, update, status, cancel, check-in; 9 unit tests; typed client `src/lib/api/appointments.ts`; pages `/appointments`, `/appointments/new`, `/appointments/:appointmentId`; patient chart Appointments tab; dashboard counter; reports counter.
- Gaps found: no REQUESTED / PENDING_CONFIRMATION / CHECKED_IN / RESCHEDULED statuses; slots hardcoded 09:00–17:00 in 30-minute steps (no doctor availability, breaks or time off); no booking source, cancellation reason, created-by/updated-by, reschedule count; no `confirm`, `reschedule`, `checkin`, `complete` or `manage_schedule` permissions; no reschedule / start / complete / no-show endpoints; no appointment notifications; no calendar views, no pagination or department filter in the UI; no doctor schedule screen; booking form sent a hardcoded 30-minute duration.
- Reused: rows/permissions/audit patterns, `withRlsContext`, `Notifications` table, `AppException`, UI design system and shell, existing routes (`/appointments`, `/appointments/new`, `/appointments/:appointmentId`) and patient chart tab.

### 2. Database changes (all forward-only; no existing row deleted)
- Migration `20261231090000_appointments_scheduling`:
  - `appointment_status` extended via type swap: REQUESTED, PENDING_CONFIRMATION, CONFIRMED, CHECKED_IN, IN_PROGRESS, COMPLETED, CANCELLED, NO_SHOW, RESCHEDULED. Legacy `SCHEDULED` rows (and their logs) become `PENDING_CONFIRMATION`; default is now `PENDING_CONFIRMATION`. The old `appointments_active_doctor_time_key` index was dropped and recreated for the new active status list.
  - New enum `appointment_source` (RECEPTION, PHONE, ONLINE, WALK_IN, REFERRAL, OTHER); new columns on `appointments`: `booking_source` (default RECEPTION), `cancellation_reason`, `reschedule_count` (default 0), `created_by_id`, `updated_by_id` (FK users, ON DELETE SET NULL).
  - New tables: `doctor_schedules` (doctor, day_of_week 0–6, start/end time, slot_minutes, is_active, check constraints, updated_at trigger), `doctor_schedule_breaks` (schedule, start/end time, label), `doctor_time_off` (doctor, date, optional start/end for partial day, reason). No schedule rows are seeded.
  - RLS enabled and forced on the three new tables; policies: SELECT for `appointments.view` or `appointments.manage_schedule`; INSERT/UPDATE/DELETE only for `appointments.manage_schedule`. Appointment UPDATE policy and status-log INSERT policy widened to the new workflow permissions. New permissive notification INSERT policy `notifications_insert_appointments` lets appointment staff notify the assigned doctor (raw INSERT without RETURNING). `gmt_app` grants added.
- Migration `20261231091000_appointments_directory_access`: adds SELECT-only policy `user_roles_select_appointments` for `appointments.view` / `appointments.manage_schedule`. Without it the doctor lookup (`roles: { some: { role: { slug: 'doctor' } } }`) returned no doctors for receptionists under RLS (found by live authenticated check). Role overrides remain private.
- Live: both migrations applied to Supabase (`prisma migrate deploy`, 13 migrations total). Seed now reports **66 permissions, 13 roles, 235 role-permission links**.

### 3. Permissions and security
- Added to the catalogue and seed: `appointments.confirm`, `appointments.reschedule`, `appointments.checkin`, `appointments.complete`, `appointments.manage_schedule` (`appointments.update` description updated).
- Roles: admin gets all appointment permissions; doctor gets view/create/update/confirm/cancel/reschedule/checkin/complete/manage_schedule; receptionist gets view/create/update/confirm/cancel/reschedule/checkin; nurse gets view/create/update/checkin. No role gets unrestricted access; marketing has none.
- Doctor own-queue scoping in `AppointmentsService`: a user whose roles include `doctor` and no broad role (super_admin, admin, receptionist, nurse, ward_warden, billing_staff) only lists, opens, reschedules and actions their own appointments (other doctors' appointments return 404). Schedules: a doctor-only user can read/change only their own schedule.
- Every endpoint uses JWT auth + `@RequirePermissions`; list / transitions / schedule changes are validated again in the service (target-status permission map, manage_schedule checks). Audit rows are written in the same transaction for create, update, reschedule, confirm, cancel, check-in, start, complete, no-show, schedule update and time-off create/delete. Detail includes recent audit events only when the actor has `audit_logs.view`.
- Concurrency: booking and rescheduling take a PostgreSQL transaction advisory lock (`pg_advisory_xact_lock(hashtext(doctorId:date))`) before the overlap query; row changes lock the appointment with `SELECT … FOR UPDATE`; the partial unique index is the final database guard (P2002 is mapped to 409 `APPOINTMENT_CONFLICT`).

### 4. API endpoints (`/api/v1/appointments`)
- Preserved: `GET /appointments` (now includes department), `GET /appointments/overview` (extended counters), `GET /appointments/options`, `GET /appointments/available-slots`, `GET /appointments/patients/:patientId`, `GET /appointments/:id` (adds created/updated by and audit events), `POST /appointments`, `PATCH /appointments/:id`, `PATCH /appointments/:id/status`, `PATCH /appointments/:id/cancel`, `POST /appointments/:id/check-in`.
- New: `GET /appointments/calendar?from&to&doctorId&departmentId` (max 62 days), `POST /appointments/:id/confirm`, `POST /appointments/:id/reschedule`, `POST /appointments/:id/start`, `POST /appointments/:id/complete`, `POST /appointments/:id/no-show`, `GET /appointments/schedules?doctorId`, `PUT /appointments/schedules/:doctorId`, `POST /appointments/schedules/:doctorId/time-off`, `DELETE /appointments/time-off/:timeOffId`.
- Slots come only from the doctor's configured working blocks, minus breaks, time off and active appointments; `validateAgainstSchedule` rejects `SCHEDULE_NOT_CONFIGURED`, `OUTSIDE_SCHEDULE`, `BREAK_CONFLICT`, `DOCTOR_TIME_OFF`, `SLOT_ALIGNMENT_INVALID`, `DURATION_INVALID`, `TIME_RANGE_INVALID`. Duration defaults to the block's slot length when not given.
- Timezone: day bounds and "today" use `HOSPITAL_TIMEZONE` (default `Asia/Karachi`) via `appointment-time.ts`; dates are stored as the hospital-local midnight instant, consistent with existing conventions.
- Notifications: in-app rows (category APPOINTMENT, link `/appointments/:id`) for the assigned doctor on booking, confirm, reschedule, cancel, check-in, start, complete and no-show (skipped when the actor is the doctor). No email/SMS provider exists, so none is claimed.
- `ReportsModule` updated to count REQUESTED + PENDING_CONFIRMATION in its `scheduled` field after removing the old SCHEDULED enum value.

### 5. Frontend
- Typed client `src/lib/api/appointments.ts` rewritten (new statuses/source, actions helper, booking validation, calendar range/month-grid helpers, all new endpoints). Status colours added in `src/lib/format.ts`.
- `/appointments`: overview stat cards (total, today, pending requests, confirmed, completed, cancelled/no-show), List / Day / Week / Month views (no drag-and-drop), search, date, status, doctor and department filters, server pagination (10 per page), loading/error/empty/permission states, link to Doctor schedules for `appointments.manage_schedule`.
- `/appointments/new`: 5-step booking wizard (patient search → department/doctor → date + backend slots → type/source/priority/reason/notes → review). Client validation mirrors server rules; submit sends no hardcoded duration.
- `/appointments/:appointmentId`: role- and status-aware actions (confirm, check in, start, complete, no-show, reschedule with slot picker, cancel with reason), booking metadata (source, reschedule count, booked/updated by, cancellation reason), status history and audit events.
- New `/appointments/schedule`: per-doctor weekly blocks (day, start, end, slot length), breaks, time-off list/create/remove; read-only unless the user has `appointments.manage_schedule`; route added in `src/App.tsx`.

### 6. Tests and builds
- API typecheck (`npm run typecheck`): **pass**. API build (`nest build`): **pass**.
- API Jest: **14 suites, 120 tests, 120 pass** (including new `appointment-time.spec.ts` and rewritten `appointments.service.spec.ts`: **47 pass** covering creation, invalid patient/doctor/department, invalid date, no schedule, break/time-off rejection, conflict, P2002 concurrent-booking mapping, slot generation, permissions, confirm, check-in, start, complete, cancel, no-show, reschedule, doctor scoping, schedule validation/save, time-off).
- Prisma validate + generate: pass. `npm run db:verify` (PGlite, all 13 migrations in order): **19/19 pass**.
- Frontend build (`npm run build`): **pass**. Frontend Vitest: **72 of 74 pass**; new `src/lib/api/appointments.test.ts` **18/18 pass** (mapping, action/permission matrix, booking validation, calendar helpers, API calls). The 2 failures are the pre-existing `src/lib/api/auth.test.ts` "AUTH_NOT_CONFIGURED" tests, unchanged by this session.

### 7. Live and security verification
- Live RLS/security script `apps/api/scripts/verify-appointments-rls.mjs` (`npm run verify:appointments-rls`, one transaction, all rolled back): **19/19 pass** — receptionist creates/reads appointment, unique index rejects the same doctor/date/slot, status log insert allowed, doctor notification insert allowed, receptionist blocked from schedule/time-off writes, doctor can read own schedule and add own time off, marketing sees 0 appointments/schedules/time-off and cannot create, RLS enabled+forced on all five tables.
- `npm run verify:marketing-rls`: **pass** (marketing sees 0 rows; appointments still in sensitive table list).
- API restarted with the new build (port 8080); `GET /health/ready` 200; unauthenticated `/appointments`, `/overview`, `/options`, `/available-slots`, `/calendar`, `/schedules` return 401.
- Live authenticated read check with temporary Supabase users (receptionist + doctor created for the check and removed afterwards; no patient data written): `/rbac/me` returned the new permissions, `/appointments` 200, `/overview` 200, `/options` listed the doctor, `/calendar` 200 and rejected a >62-day range (422), `/available-slots` 200 `[]` for a doctor with no schedule, doctor read own empty schedule, receptionist PUT schedule 403, doctor `/appointments` 200, create with invalid patient returned 404, invalid token 401. The earlier run of this check exposed the missing `user_roles` SELECT policy; fixed by `20261231091000_appointments_directory_access` and re-run clean.
- **Not live-verified**: an authenticated HTTP create → conflict → reschedule → check-in → complete flow against real users. Those rules are covered by unit tests and the rolled-back database script (conflict index), but no write was made to the production database on purpose (audit rows are append-only).

### 8. Known limitations and remaining tasks
- **Browser-verified**: not done. Signed-in browser review of the appointments screens, booking wizard, calendar and schedule page requires the user to sign in in the Freebuff Browser panel; the agent has no sign-in credentials.
- Patient role: not implemented (no patient accounts/identity link; blocked like the patient portal).
- Appointment reminders: no scheduler/cron or email/SMS provider exists; only in-app notifications are generated.
- Duplicate-slot prevention is guaranteed by the unique index at database level; overlapping different start times are prevented by the advisory lock + overlap query in one transaction (not by an exclusion constraint).
- `auth.test.ts` has 2 pre-existing failures.
- Recommended next session: sign in and walk through booking, conflict, reschedule and check-in in the browser; add DOM-level component tests if a test DOM library is approved; add appointment reminders once a job runner/provider exists; then continue the remaining mission items (content approval/scheduling, conversion analytics, patient portal identity design).
