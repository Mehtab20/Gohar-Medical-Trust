# Testing strategy

Last updated: 26 December 2026. Every result below was executed in this
environment. Nothing is copied from a plan.

## 1. Layers

| Layer | Tool | Scope |
|-------|------|-------|
| Unit | Jest + ts-jest | pure logic: permission resolution, env validation, audit sanitising, guards with stubs, user administration guards, Supabase admin client with a mocked `fetch` |
| End-to-end (no database) | Jest + Supertest | application boot, health, authentication rejection, DTO validation |
| Database rules | PGlite (PostgreSQL in WASM) via `npm run db:verify` | migrations, RLS visibility, deny by default, explicit DENY, append-only audit, check constraints, last super admin guard |
| Frontend | Vitest + React Testing Library | **Not set up yet** |

## 2. Commands

```bash
cd apps/api
npm run typecheck      # tsc, src and prisma
npm run lint           # eslint
npx prettier --check "src/**/*.ts" "test/**/*.ts" "prisma/**/*.ts"
npm test               # unit
npm run test:e2e       # Supertest, no database needed
npm run db:verify      # migrations + RLS on PGlite
npm run build          # nest build
```

CI (`.github/workflows/ci.yml`) runs all of the above, then applies the
migrations to a PostgreSQL service container, seeds, and builds.

## 3. Results on 26 December 2026

| Check | Result |
|-------|--------|
| `tsc --noEmit` (src + prisma) | Pass, no errors |
| `eslint` | Pass, no errors |
| `prettier --check` | Pass |
| Unit tests | **43 passed**, 6 suites |
| End-to-end tests | **6 passed**, 1 suite |
| Database verification | **16 of 16 checks passed** on PGlite |
| `nest build` | Pass |
| Frontend build | Not run in this change |

Two defects were found by these tests and fixed:

1. An explicit `ALLOW` re-added a permission that an explicit `DENY` had
   removed. Deny now wins in both orders.
2. `WRITE` policies declared with `FOR ALL` also granted `SELECT`, so
   `departments.manage` silently allowed reading departments without
   `departments.view`. Policies are now declared per command.

## 4. What is not verified

- **No live PostgreSQL or Supabase project.** The departments, rooms and staff
  account endpoints have never run against a real database. Their SQL is
  checked by Prisma generation and by migrations that apply cleanly, not by
  execution.
- **Supabase Auth provisioning is mocked.** `SupabaseAdminClient` is tested
  against a fake `fetch` response. No real login has been created.
- **No Supabase sign-in.** `/auth/session` and `/auth/refresh` are untested
  against a real project, so token verification against a real JWKS is unproven.
- **PGlite is not Supabase.** It proves policy logic and SQL syntax. Pooler
  behaviour, extensions and role setup on Supabase still need a real run.
- **No frontend tests.** The React app is unchanged in this milestone.
- **No load, penetration or accessibility tests.**

## 5. Next tests to write, in order

1. Integration tests for departments and rooms against PostgreSQL (CI already
   starts one): create, duplicate code, archive with rooms, room capacity rules.
2. RLS integration tests on the same database, replacing the PGlite stand-in.
3. Authentication tests with a locally issued token: valid, expired, wrong
   issuer, wrong audience, inactive user, unprovisioned user.
4. Integration tests for the user management endpoints against PostgreSQL:
   create, duplicate e-mail, role replacement, deactivation and the last
   super admin rule through HTTP, not only through the database.
5. Vitest for the frontend auth provider and permission-aware navigation.

## 6. Rules

- A test that did not run is reported as not run. A skipped test is not a pass.
- Tests never call a real external service without credentials from the
  environment; they start a local database instead.
- Security tests are part of the definition of done for each module, not a later phase.
