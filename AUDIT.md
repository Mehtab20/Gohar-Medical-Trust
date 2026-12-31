# Repository Audit and Architecture Assessment

> **Project:** Gohar Medical Trust Hospital Information Management System (HIMS)
> **Audit date:** 25 December 2026
> **Auditor:** Engineering collaborator (Freebuff)
> **Scope:** Full repository at commit `2c2a294` plus uncommitted working tree
> **Purpose:** Discovery before any architecture change. No product code was changed.

Legend:

- **Verified** — read directly in the code or observed by running a command.
- **Assumption** — plausible but not proven. Must be confirmed.
- **Recommendation** — proposed action, not yet approved.

---

## 0. Summary

The repository is a **working single-page React application with a Convex serverless backend**.
It is not a PostgreSQL + NestJS system. It has no public website portal, no patient portal,
no automated tests and no CI/CD.

The code is present and compiles, but it **cannot be signed into**. Sign-in is hard-blocked
because no authentication provider is configured. Because of that, no module has been
tested end to end.

The master prompt asks for a PostgreSQL + NestJS architecture. That target is sound, but the
current code is Convex-specific in about 4,755 lines of backend code and 140 server functions.
A migration is a real project, not a refactor. Section 5 gives the options and a cost estimate.

| Area | State |
|------|-------|
| Frontend | Present, compiles, 13 nav modules, 27 routes |
| Backend | Present, Convex only, 140 functions, 22 tables |
| Database | Convex document store. No PostgreSQL, no migrations, no SQL |
| Auth | Config scaffold only. No provider. Sign-in impossible |
| Public website portal | Absent |
| Patient portal | Absent |
| Tests | None (0 test files, no test runner, no CI) |
| Docs | 3 files that describe the *Convex* design, not the target design |
| Deployed backend | Not verified. Functions were never deployed for this working tree |

---

## 1. Existing Architecture Assessment

### Verified

| Item | Finding |
|------|---------|
| Build tool | Vite 6, React 18.3, TypeScript 5.6, `strict: true` |
| Styling | Tailwind 3.4 + shadcn-style local components (Radix primitives) |
| Routing | `react-router-dom` v6, all routes in one file `src/App.tsx` |
| Backend | Convex 1.42 (`convex/` folder), called through `convex/react` hooks |
| State | No TanStack Query, no React Hook Form, no Zod. Forms use local `useState` |
| Auth | `convex/auth.config.ts` lists two providers; neither resolves to a real issuer |
| Package manager | npm scripts; docs still say Bun. Node v24 present, `node_modules` absent |
| Size | 124 `.ts`/`.tsx` files: convex 4,755 lines, src 11,356 lines |
| Variants | `convex/auth.ts` duplicates `users/queries.ts` logic; `helpers/permissions.ts` has a stub function with no body |

### Deviations from the master prompt

| Required | Actual |
|----------|--------|
| NestJS + REST + OpenAPI | No HTTP API. Convex RPC functions |
| PostgreSQL / Supabase | Convex document store |
| TanStack Query, RHF, Zod | Not installed |
| Four portals | One portal (internal staff app) |
| Modular monolith with modules | Folder-per-module in Convex, acceptable shape, but tied to Convex runtime |
| Automated tests | None |

**Assessment:** the frontend layer is usable and worth keeping. The backend layer is a
prototype. It proves the workflows, but it does not meet the stated production architecture,
and its security model has a real defect (section 10, risk R1).

---

## 2. Features and Verified Implementation Status

"Present" means the files exist and the code path is written. **"Verified" is only claimed
where a build, a typecheck or a rendered page was actually observed.** No module page was
rendered, because sign-in is blocked.

### Frontend pages, verified by reading the code

| Module | List | Create | Detail | Notes |
|--------|------|--------|--------|-------|
| Dashboard | yes | — | — | Live KPI queries, permission-gated actions |
| Patients | yes | yes | yes + edit | MRN search, tabs |
| Appointments | yes | yes | yes | Week calendar, slot picker |
| ADT / Wards | yes | yes (admit) | — | Discharge/transfer actions in page |
| Medical records | yes | yes | yes | SOAP fields, vitals, confidentiality flag |
| Laboratory | yes | yes | yes | Collect, result entry, cancel |
| Radiology | yes | yes | yes | Perform, report |
| Pharmacy | yes | yes | yes | Dispense, stock deduction |
| Billing | yes | yes | yes | Payments, refunds, claims |
| Inventory | yes | yes | yes | Stock movements, alerts |
| Staff | yes | yes | yes | Directory, credentials |
| HR | yes | — | — | Rota and attendance on one page |
| Reports | yes | yes (snapshot) | — | Operational, financial, clinical |
| Admin | yes | — | — | Users, departments, rooms, settings, audit log |

### Known incomplete pieces (verified)

1. **Sign-in does not work.** `src/pages/auth/index.tsx` shows a fixed error message on submit.
2. **Patient detail tabs "Appointments" and "Billing history" show "Coming soon".**
3. **`convex/adt/queries.ts` and `convex/departments/queries.ts` have no permission checks** —
   0 of 11 queries check the caller. Any caller can read admissions and department data.
   This contradicts "enforce authorization on the backend".
4. **`convex/helpers/permissions.ts`** exports `getCurrentUserOrThrow` with an empty body
   (returns `undefined`). It is unused, but it is a trap for future code.
5. **No audit logging in most modules.** `recordAudit` exists and is called by some new modules,
   not by patients, appointments, records, lab. Audit coverage is partial.
6. **`convex/_generated/*` are local hand-written placeholders** (git-ignored). Real types come
   only from a linked Convex deployment.
7. **`public/test.html`** is a leftover proxy test page serving in production builds.

### Status claims in the docs vs reality

`AI_CONTEXT.md` and `README.md` mark phases 1–6 "Done". Verified reading shows: tables,
queries, mutations and pages do exist. But "functional" is not proven, because no page was
opened and no test exists. The docs also still list "Convex" as a deliberate architecture
decision — directly opposite to the master prompt.

---

## 3. Dependency Analysis

### Verified, from `package.json`

| Group | Packages | Assessment |
|-------|----------|------------|
| Runtime | react, react-dom, react-router-dom | Keep |
| Backend | `convex`, `convex-helpers` | Removed by the target architecture |
| UI | 5 Radix packages, lucide-react, framer-motion, sonner, class-variance-authority, clsx, tailwind-merge | Keep, low risk |
| Client state | zustand | Installed, **not used anywhere** (verified: no import) |
| Missing for target | TanStack Query, React Hook Form, Zod, NestJS, an ORM, a test runner | Must be added per phase |

### Risks

- **Bun vs npm conflict (verified).** Docs say Bun; `bun.lock` was deleted; `package-lock.json`
  exists; `npm ci` fails because the lockfile is out of sync with `package.json`. Fresh
  installs are therefore not reproducible. Fix: regenerate the lockfile once and pick one
  package manager.
- **No dependency scanning.** No Dependabot, no `npm audit` in CI, no lockfile review.
- **Outdated-by-design docs.** `ARCHITECTURE.md` says "Tailwind CSS 4" but the repo uses
  Tailwind 3.4.

---

## 4. Data Model and Database Assessment

### Verified

22 tables, 58 indexes in `convex/schema.ts`:

`users`, `patients`, `appointments`, `medicalRecords`, `billingInvoices`, `payments`,
`prescriptions`, `labOrders`, `radiologyOrders`, `inventoryItems`, `inventoryTransactions`,
`suppliers`, `departments`, `rooms`, `bedAssignments`, `staff`, `staffSchedules`,
`insuranceClaims`, `auditLogs`, `settings`, `reports` (21 named) plus one nested-shape table count.

### What is good

- Every table has indexes that match its queries.
- Foreign keys are typed (`v.id("patients")`).
- Clinical data is never hard-deleted; status fields are used.
- Money is stored as `number` — fine for a PKR-scale clinic ledger, but see below.

### What does not meet the target standard

| Gap | Detail | Consequence in PostgreSQL |
|-----|--------|---------------------------|
| No RBAC tables | Roles are a string union on `users`. `PERMISSIONS` is a hard-coded map in `constants.ts` | The prompt requires `roles`, `permissions`, `role_permissions`, `user_roles`, `user_permission_overrides`. Must be designed from scratch |
| No unique constraints | `patients.medicalRecordNumber`, `billingInvoices.invoiceNumber` are indexed but not unique | Duplicate MRNs and invoice numbers are possible. Add `UNIQUE` |
| No transactions across tables | Admission, dispensing, payment posting each patch several documents | Convex gives per-mutation atomicity; PostgreSQL needs explicit `BEGIN … COMMIT` jobs for admit/discharge/dispense/pay |
| `v.object({})` on `auditLogs.changes` and `reports.parameters` | Free-form blobs | Store as `jsonb` with a documented shape |
| Address duplicated | `patients.address`, `suppliers.address` as nested objects | Normalize to columns or an `addresses` table |
| No soft-delete columns | `isActive` on users only | Add `deleted_at` / `archived_at` where retention policy needs it |
| No row-level security | All access control is in application code | Add PostgreSQL RLS policies for patient-scoped tables |
| Money as float | `v.number()` | Use `numeric(12,2)` in PostgreSQL |
| Settings is a single row with no key | Fixed columns | Keep one row, but version and audit it |
| No retention/archive design | None | Needed for clinical and audit data |

**Assumption to confirm with the hospital:** which modules are actually in daily use.
`staffSchedules`, `insuranceClaims` and `reports` look like they were added for completeness,
not from a stated need.

---

## 5. Convex Dependency Inventory and Migration Implications

### Inventory (verified)

| Area | Count | Files |
|------|-------|-------|
| Convex functions | 140 exported `query`/`mutation` | 33 module files under `convex/*/` |
| Schema | 22 tables, 58 indexes | `convex/schema.ts` |
| Helpers | permission check, audit insert | `convex/helpers/access.ts` |
| Auth | `auth.config.ts`, `auth.ts` | 2 files |
| Frontend coupling | `useQuery`/`useMutation`/`useConvex` calls, `ConvexProvider`, `Doc<>` types | Most of `src/pages/*` and `src/providers/*` |

Every page imports `api.*` from `convex/_generated/api`. That is the hard boundary: the
migration touches **every page**, even if the UI markup stays.

### Options

| Option | Work | Risk | Fit to master prompt |
|--------|------|------|----------------------|
| **A. Migrate now, before more features** | New NestJS API, PostgreSQL schema, RBAC tables, 140 endpoints, refactor all pages to TanStack Query | High, but the code base is small (16k lines) and no real data exists yet | Full |
| **B. Write the PostgreSQL + NestJS core first, keep Convex running, and move modules one at a time** | Slower start, two backends temporarily, no big-bang breakage | Medium. Needs clear ownership of each module during the overlap | Full, reached later |
| **C. Keep Convex, document the deviation** | Almost none now | Deep: no RLS, no SQL, vendor lock-in, the prompt's security requirements cannot be met | None |

**Owner decision (25 Dec 2026): Option B, on the approved stack — Supabase PostgreSQL, Prisma,
NestJS, Supabase Auth, custom RBAC + RLS, React + TanStack Query, Supabase Storage.** The full
plan is in [`MIGRATION_PLAN.md`](./MIGRATION_PLAN.md). Convex stays deployed until the last
module passes acceptance.

**Recommendation: Option B, with a hard rule that no new feature is written in Convex.**
Reasons: the frontend shell, design system and screens are worth keeping; a big-bang rewrite
throws that away; a module-at-a-time move keeps the project demonstrable at every step. The
cost of Option A is not much lower, because the RBAC tables, migrations and API contracts must
be built either way.

**Do not start with a data copy.** There is no production data (assumption: the only Convex
deployment holds test rows). Confirm this before designing a migration script.

### Module move order (recommended)

1. Auth, users, roles, permissions, audit (everything depends on it).
2. Departments and rooms (small, referenced by many).
3. Patients, then appointments, then medical records.
4. ADT, then lab, radiology, pharmacy.
5. Billing and payments, then inventory.
6. Staff and HR, then reports, then settings.
7. Public website and patient portal (new; not a migration).

---

## 6. Proposed PostgreSQL + NestJS Architecture

```
                    ┌─────────────────────────────┐
  Public site ──────▶  nginx / reverse proxy      │
  Staff app  ───────▶  TLS, rate limit, CSP       │
  Patient portal ───▶ └──────────┬──────────────────┘
                                 │
                 ┌───────────────┴───────────────┐
                 │  NestJS API (modular monolith)│
                 │  /api/v1/*  · OpenAPI        │
                 │  guards: JWT → permission    │
                 │  modules: patients, ...      │
                 │  Prisma or Drizzle + SQL     │
                 └───────────────┬───────────────┘
                                 │
        ┌────────────────────────┼─────────────────────────┐
        │                        │                         │
  PostgreSQL 16            Object storage            Redis (later,
  RLS, migrations          (private buckets)         only if measured)
        │
   audit_logs (append only), scheduled jobs via pg cron or BullMQ
```

Key decisions to approve:

| Decision | Proposal | Why |
|----------|----------|-----|
| API shape | REST, `/api/v1`, one controller per module, DTOs with `class-validator` | Matches the prompt; testable; OpenAPI free |
| DB access | **Pick one**: Prisma (mature, typed, good migrations) or Drizzle (SQL-first, lighter). I lean Drizzle for RLS and raw SQL control | Prompt wants SQL as source of truth. Prisma's RLS story is weaker |
| Auth | Supabase Auth (GoTrue) for identity, JWT verified by NestJS, app roles in PostgreSQL | Prompt allows Supabase Auth subject to review. Alternative: own JWT + argon2 if vendor independence matters more |
| Authorization | PostgreSQL tables for roles/permissions + a NestJS `PermissionsGuard` + RLS for patient scope | Prompt requirement |
| Hosting | Supabase (managed Postgres + storage + auth) for phase 1 | Lowest ops cost for a trust hospital |
| File storage | Private Supabase bucket, signed URLs, malware scan on upload | Prompt requirement |
| Background jobs | Skip until a measured need. Clock-in reminders and report snapshots are candidates | Prompt says avoid premature infra |

---

## 7. Recommended Folder Structure

```
gohar-medical-trust/
├── apps/
│   ├── api/                       # NestJS
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── common/            # guards, interceptors, filters, decorators
│   │   │   ├── config/            # env validation with Zod
│   │   │   ├── database/          # client, migrations runner
│   │   │   └── modules/
│   │   │       ├── auth/
│   │   │       ├── users/
│   │   │       ├── rbac/
│   │   │       ├── patients/
│   │   │       ├── appointments/
│   │   │       ├── medical-records/
│   │   │       ├── adt/
│   │   │       ├── laboratory/
│   │   │       ├── radiology/
│   │   │       ├── pharmacy/
│   │   │       ├── billing/
│   │   │       ├── inventory/
│   │   │       ├── staff/
│   │   │       ├── hr/
│   │   │       ├── reports/
│   │   │       ├── audit/
│   │   │       └── settings/
│   │   ├── prisma/ or drizzle/    # schema + versioned migrations
│   │   └── test/                  # e2e (supertest)
│   ├── web/                       # staff app (current src/ moves here)
│   │   └── src/{components,pages,hooks,lib,providers,api}/
│   ├── portal/                    # patient portal (separate app, shared UI package)
│   └── public-site/               # marketing site
├── packages/
│   ├── ui/                        # design system, shared by all apps
│   ├── contracts/                 # OpenAPI-generated client types + Zod schemas
│   └── config/                    # eslint, tsconfig, tailwind presets
├── docs/                          # the 10 documents listed in the prompt
├── .github/workflows/             # lint, typecheck, test, migration check
└── docker-compose.yml             # local Postgres for development
```

Rule: one business rule, one place. A NestJS service owns each rule. Controllers only
translate HTTP. The web app never computes money, stock or permissions itself.

---

## 8. Authentication and RBAC Architecture

### Identity and session

- Supabase Auth issues the JWT. NestJS verifies the signature with the project JWKS.
- No JWT in `localStorage`. Use an httpOnly, `Secure`, `SameSite=Lax` session cookie set by
  the API, or Supabase's SSR cookie support.
- Access token 15 min, refresh 8 h, idle timeout 30 min for clinical workstations.
- Shared workstation support: fast user switch, and a visible "signed in as" banner.
- MFA (TOTP) required for `super_admin`, `admin`, `billing.refund`, `system.users.manage`.

### Authorization model

```
roles(id, code, name, is_system)
permissions(id, code, module, action)          -- e.g. patients.create
role_permissions(role_id, permission_id)
user_roles(user_id, role_id)
user_permission_overrides(user_id, permission_id, effect)  -- allow | deny
```

Effective permission = role union, then overrides applied, then a deny wins.

Enforcement layers, all three required:

1. **Route guard** — `@RequirePermission('patients.create')`.
2. **Service check** — scope check (department, ward, own patients) where the guard is not enough.
3. **PostgreSQL RLS** — patient-scoped tables filter by `current_setting('app.user_id')` and
   the user's scope. This is the backstop if code is wrong.

Also required by the prompt and missing today:

- Emergency "break glass" access: time-boxed, reason required, loudly audited, admin notified.
- Append-only `audit_logs` with a DB trigger that blocks `UPDATE`/`DELETE`.
- Regular access review report (who can see what).

**Permission identifier set** should follow the prompt's dotted form, not the current
`"crud"` string. The current model cannot express `billing.refund` separately from
`billing.create`.

---

## 9. Portal Separation and Deployment Strategy

| Portal | Audience | Auth | Deploy |
|--------|----------|------|--------|
| Public site | Anyone | None | Separate static build, own domain, no API access except public form endpoints |
| Patient portal | Verified patients / guardians | Patient identity + OTP, separate role namespace | Separate static build, same API, patient-scoped tokens |
| Staff app | Employees | Staff identity + MFA for privileged roles | Separate static build, VPN or IP allow-list recommended |
| Admin | `admin`, `super_admin` | MFA mandatory | Same app, separate route tree and stricter session policy |

Rules:

- Four builds, one API. No shared cookie domain between public and staff.
- Public form endpoints (appointment request, feedback) get their own rate limit, captcha and
  write-only DTOs. They must never return patient data.
- Patient portal reads go through a `patient-self` scope. A guardian link must be an explicit,
  revocable consent row, not a shared password.
- Secrets only in the host's secret store. `service_role` keys never reach a browser bundle.

**Current state:** none of this exists. The single app is the staff app.

---

## 10. Security, Performance and Quality Risks

| # | Risk | Severity | Evidence | Action |
|---|------|----------|----------|--------|
| R1 | Admission and department queries are unauthenticated | **High** | `convex/adt/queries.ts`, `convex/departments/queries.ts`: 0 auth checks in 11 queries | Fix now if the Convex app is ever exposed; do not carry this into the new API |
| R2 | No working authentication | **High** | `auth.config.ts` providers unresolved; sign-in returns a fixed error | Blocks all verification and any demo |
| R3 | Permission model cannot express fine actions | **High** | `constants.ts` uses `"crud"` strings; no `billing.refund` | Replace with dotted permissions in PostgreSQL |
| R4 | Audit coverage is partial | **Medium** | `recordAudit` called by some modules only; no read logging on PHI | Log every PHI read and every write, in one interceptor |
| R5 | Secrets exposure risk | **Medium** | Frontend reads `VITE_CONVEX_URL`; no secret handling doc | Env validation, no `VITE_`-prefixed secrets, `.env.example` only |
| R6 | No tests and no CI | **Medium** | 0 test files, no `.github/` | Phase 1 must add a test runner and a CI workflow |
| R7 | Build is a single 803 kB bundle | **Low** | `npm run build` warning | Route-level `lazy()` in the web app |
| R8 | N+1 reads in list queries | **Low** | `listStaff` loads all users and departments then maps | Fine at clinic scale; move to joins in SQL |
| R9 | Client-side filtering of lists | **Low** | Staff/patient search filters in the query or in memory | Add pagination in the SQL API |
| R10 | Placeholder generated types | **Low** | `convex/_generated` hand-written | Disappears with NestJS + OpenAPI types |
| R11 | Leftover `public/test.html` | **Low** | Present | Delete |
| R12 | Stale, contradictory docs | **Medium** | `ARCHITECTURE.md` and `AI_CONTEXT.md` argue *for* Convex | Rewrite against the approved architecture |
| R13 | No backup or restore plan | **High** for production | Nothing in repo | Supabase PITR + a documented restore drill before go-live |
| R14 | No data protection assessment | **High** for production | Nothing in repo | Assess against applicable Pakistani law and hospital policy; do not claim compliance |

Performance: the prompt asks for measurable targets. Proposed targets to approve:
API p95 < 300 ms for list endpoints at 50 concurrent users; page interactive < 2 s on a 3G
profile; patient search < 500 ms at 50k patient rows. Measure before and after; do not claim
a speedup without a measurement.

---

## 11. Prioritized Implementation Roadmap

| Phase | Goal | Exit criteria |
|-------|------|---------------|
| **0. Decide and document** (this audit) | Approve target stack, DB tool, auth choice, migration option | Signed-off `ARCHITECTURE.md` v2; written decision log |
| **1. Foundations** | Monorepo, NestJS skeleton, PostgreSQL local via Docker, migrations, env validation, CI (lint + typecheck + test), test runner | `GET /api/v1/health` returns 200 in CI; first migration applies and rolls back |
| **2. Identity and RBAC** | `users`, `roles`, `permissions` tables; Supabase Auth wiring; JWT guard; permission guard; RLS baseline; audit trigger | Authorization test suite: a receptionist gets 403 on `billing.refund`; audit row written |
| **3. Patients and departments** | First real module end to end, web app switched to TanStack Query for it | Create, read, update patient; unique MRN enforced by the DB; 10 integration tests |
| **4. Appointments and records** | Scheduling with conflict check; EHR create/read with confidentiality | Double-booking rejected in a DB transaction; test proves it |
| **5. ADT, lab, radiology** | Admissions, transfers, results | Admit/discharge in one transaction; bed count cannot go negative |
| **6. Pharmacy and billing** | Dispense with stock; invoice and payment posting | Dispense is atomic; refund requires `billing.refund`; audit on both |
| **7. Inventory, staff, HR** | Stock, directory, rota | Low-stock and expiry reports from SQL views |
| **8. Reports and admin** | Reporting, settings, audit viewer | Report numbers reconcile with a hand-written SQL check |
| **9. Public site and patient portal** | New portals | Public pages expose no PHI; patient sees only own data |
| **10. Hardening and handover** | Backups, restore drill, performance pass, usability test with staff | Documented restore drill; measured p95; staff sign-off |

Each phase ends with: docs updated, tests green, build passing, and a short demo note that
says what was verified and what was not.

---

## 12. First Implementation Milestone and Acceptance Criteria

**Milestone 1 — "A signed-in user with an enforced permission"** (Phase 1 + start of Phase 2)

Deliverables:

1. Monorepo layout from section 7, with `apps/api`, `apps/web` (existing UI moved, still on
   Convex for now), `packages/contracts`, `packages/ui`.
2. NestJS app with: config validation, structured logging, global exception filter,
   `/api/v1/health`, OpenAPI at `/api/docs`.
3. PostgreSQL 16 in `docker-compose.yml`; migration tool chosen; `001_init` migration creates
   `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `audit_logs` (append-only
   trigger), plus a seed of the 10 roles and the dotted permission list.
4. `POST /api/v1/auth/login` (Supabase or local, per approval), `GET /api/v1/auth/me`,
   `POST /api/v1/auth/logout`. httpOnly cookie.
5. `PermissionsGuard` + one protected sample endpoint `GET /api/v1/users` requiring
   `system.users.view`.
6. Test: a user without the permission gets 403 and an audit row is written.

Acceptance criteria (all must be observed, not assumed):

- [ ] `docker compose up` gives a clean database; migrations apply and roll back.
- [ ] `npm test` runs unit + integration tests; the authorization test passes.
- [ ] `npm run build` passes for the API and for the web app.
- [ ] `GET /api/v1/health` returns 200 with version and DB connectivity.
- [ ] Login returns a session; `/me` returns the user with effective permissions.
- [ ] A request without a session gets 401; with a session but without the permission gets 403.
- [ ] `audit_logs` rejects `UPDATE` and `DELETE` at the database level.
- [ ] CI runs lint, typecheck and tests on push.
- [ ] `docs/` contains the 10 documents, each matching the code that exists.

Not in this milestone: any clinical module, any UI redesign, any Convex deletion, any deploy.

---

## 13. Questions I Need Answered Before Phase 1

1. **Migration option:** A (big-bang), B (parallel, module by module — recommended) or C (keep
   Convex)?
2. **Database access layer:** Drizzle (my recommendation) or Prisma?
3. **Auth:** Supabase Auth (fastest, prompt-approved) or self-hosted JWT + argon2?
4. **Convex deployment data:** does `https://ardent-elk-440.convex.cloud` hold any real data
   that must be kept? (Assumption: no.)
5. **Package manager:** npm (current lockfile) or Bun (current docs)?
6. **Scope of first demo:** is a working sign-in with enforced permissions enough for the
   hospital review, or does the demo need patient registration end to end?

---

## 14. Verified Facts vs Assumptions

**Verified by reading or running:**

- Stack is React + Vite + Tailwind + shadcn-style components + Convex. No NestJS, no SQL.
- 22 tables, 58 indexes, 140 server functions, 27 routes, 13 nav modules.
- No tests, no CI, no `.env.example`, no Postgres.
- `convex/adt/queries.ts` and `convex/departments/queries.ts` have no auth checks.
- Sign-in is hard-coded to fail.
- `npm ci` fails; `node_modules` is absent in the sandbox.
- Previous build passed (`vite build`, 803 kB bundle) — from the prior session, not re-run now.

**Assumptions to confirm:**

- The Convex deployment holds only test data.
- The hospital's real staff roles match the 10 listed roles.
- Ultrasound and ECG exist at the hospital (the prompt lists radiology but not modalities).
- The trust can host a Node service or pay for Supabase.
- Insurance claims are in scope for phase 1; many small KP hospitals settle in cash.

---

*No product code was changed for this audit. Awaiting review and approval before Phase 1.*
