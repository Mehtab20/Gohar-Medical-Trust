# Gohar Medical Trust HIMS — Architecture and Code Review (Session 12)

Date: 29 December 2026
Scope: sessions 1–11 implementation (NestJS API, Prisma/PostgreSQL, Supabase Auth, RBAC, RLS, React app)
Type: audit only. No code, migration or database change was made for this review.

Severity scale: **Critical**, **High**, **Medium**, **Low**.

## Summary

The API has a sound modular shape, a single error contract, validated input, an append-only audit table and a clear separation between authentication and authorization. No **Critical** finding was confirmed.

The main risks are:

1. RLS is applied only inside `withRlsContext`. Several business reads and break-glass operations call Prisma directly as the owner connection. They bypass RLS.
2. The frontend migration is incomplete: 34 files still depend on Convex, and legacy screens can fail the same way the dashboard did.
3. Authentication edge cases: logout is blocked by the auth guard when the access cookie is expired, refresh does not re-check account status, and concurrent 401 refreshes can race.
4. CI for the web app currently fails typecheck and does not run frontend tests or lint.

## What was checked

- Read all 62 API TypeScript files, the five migrations, Prisma schema, seed, frontend API layer, auth provider, router and main entry.
- Searched all frontend imports of Convex and `useCurrentUser`.
- Checked `/proc` process state, API health, live PostgreSQL metadata from Session 11 evidence, and ran `npx tsc -b --noEmit` (read-only) to verify the web CI step.
- Checked Git tracking of `.env` files and `.env.local` permissions.

---

## Findings

### H1 — RLS is opt-in and is bypassed by several API paths

- **Severity:** High
- **Affected files:**
  - `apps/api/src/database/prisma.service.ts`
  - `apps/api/src/modules/departments/departments.service.ts` (`list`, `findOne`)
  - `apps/api/src/modules/departments/rooms.service.ts` (`list`, `findOne`, `stats`)
  - `apps/api/src/modules/audit/audit.service.ts` (`list`; `record` when called without a transaction)
  - `apps/api/src/modules/audit/break-glass.service.ts` (`createGrant`, `review`)
  - `apps/api/src/modules/rbac/rbac.service.ts` (all methods)
  - `apps/api/src/modules/auth/auth.service.ts` (`establishSession` audit write)
- **Root cause:** The API connects as the PostgreSQL owner role (`postgres`), which has `BYPASSRLS`. `PrismaService.withRlsContext()` is the only place that runs `SET LOCAL ROLE gmt_app` and `set_config('app.user_id', …)`. Every service method that calls `this.prisma.*` directly or opens its own `$transaction` runs as the owner without an `app.user_id`. RLS policies are therefore not evaluated on those paths, even though the code and docs describe RLS as one of the four authorization layers.
  - `DepartmentsService.list/findOne`, `RoomsService.list/findOne/stats` and `AuditService.list` use direct Prisma reads.
  - `BreakGlassService.createGrant/review` uses `this.prisma.$transaction` without switching role.
  - `RbacService` and the auth session audit use direct Prisma calls.
- **Practical fix:**
  1. Wrap every business query in `withRlsContext(actor.id, …)`: departments reads, rooms reads/stats, audit list and break-glass create/review.
  2. Keep pre-auth identity/permission lookup on a separate privileged client or move it into `SECURITY DEFINER` database functions with a fixed search path. Do not mix privileged auth lookups with business reads on one client.
  3. Add a database/CI check that fails if a controller/service calls business Prisma models without a transaction context.
  4. Test with a restricted role connection where `gmt_app` is the login role, or assert `current_user = 'gmt_app'` inside the transaction.

### H2 — 34 frontend files still depend on Convex and can crash authenticated screens

- **Severity:** High
- **Affected files:** `src/main.tsx`, `src/App.tsx`, `src/hooks/use-current-user.ts`, and 32 page files under `src/pages/` (appointments, billing, lab, radiology, pharmacy, inventory, staff, HR, ADT, medical records, reports, admin settings/index/audit-log, `patients/admit.tsx`, `patients/[patientId]/index.tsx`).
- **Root cause:** Auth moved to the REST API, but `main.tsx` still mounts `ConvexProvider` with a hardcoded fallback URL (`https://ardent-elk-440.convex.cloud`) and no Convex identity. Convex `useQuery` throws errors during render when a query fails or is unauthenticated. There is no React error boundary, so a failing page unmounts the whole tree. This is the same mechanism that emptied the dashboard before Session 11. `useCurrentUser` is still used by `pharmacy/index.tsx` and `staff/index.tsx`.
- **Practical fix:**
  1. Migrate the remaining screens module by module to the REST API and TanStack Query, and remove `ConvexProvider`/`ConvexReactClient` and the hardcoded URL when the last page moves.
  2. Add a route-level React error boundary now so one failed query shows an error card instead of a blank page.
  3. Until migration is complete, mark legacy routes clearly or gate them so a Super Admin does not hit a blank screen.

### H3 — Web CI fails typecheck and never runs frontend tests

- **Severity:** High
- **Affected files:** `.github/workflows/ci.yml`, `tsconfig.json`, `package.json`, legacy pages such as `src/pages/admin/audit-log.tsx`, `src/pages/appointments/index.tsx`, `src/pages/staff/index.tsx`.
- **Root cause:** The web CI job runs `npx tsc -b --noEmit`, and that command exits 1 on the 32 unmigrated Convex pages (implicit `any` parameters and missing Convex row fields). The root `npm run lint` script exists in `package.json`, but there is no root `eslint.config.*`, so lint cannot run. The web job also has no `npm test` step.
- **Practical fix:**
  1. Fix the legacy pages or exclude them temporarily with a documented threshold as they migrate; keep `tsc --noEmit` green for `src/lib`, `src/providers`, `src/components` and migrated pages.
  2. Add a root ESLint flat config.
  3. Add `npm test` to the web CI job.
  4. Use `npm ci` instead of `npm install` in both jobs so the lockfile is enforced.

### M1 — Logout cannot clear cookies when the access cookie is expired

- **Severity:** Medium
- **Affected files:** `apps/api/src/modules/auth/auth.controller.ts` (`DELETE /auth/session`), `apps/api/src/modules/auth/authentication.guard.ts`, `src/components/layout/topbar.tsx`, `src/providers/auth-provider.tsx`.
- **Root cause:** `DELETE /auth/session` is not `@Public()`. If the access cookie has expired but the refresh cookie is still valid, the global `AuthenticationGuard` rejects the request with 401 before the controller can read the refresh cookie and clear both cookies. On the client, `signOut()` rejects, and `Topbar` calls `navigate("/auth")` only after `await signOut()` succeeds, so the user remains on the page. `AuthProvider.signOut` does clear the query cache in `finally`, but the server cookies stay.
- **Practical fix:**
  1. Mark `DELETE /auth/session` as `@Public()` and always clear cookies inside the handler; revoke the refresh token when present (best effort).
  2. In `Topbar`, navigate in a `finally` block and catch/report the error.
  3. Add a test where the access cookie is missing/expired and the refresh cookie is present.

### M2 — Refresh does not re-check account state, and parallel refreshes can race

- **Severity:** Medium
- **Affected files:** `apps/api/src/modules/auth/auth.service.ts` (`refresh`), `src/lib/api/http.ts` (`tryRefreshSession`).
- **Root cause:** `AuthService.refresh` verifies the new access token signature and claims, then sets cookies without checking `rbac.loadIdentity(verified.subject)` for an active, non-deleted account. The guard will reject later API calls, but the session cookies are reissued for a deactivated account. On the frontend, every parallel request that gets 401 calls `/auth/refresh` independently. Supabase rotates refresh tokens, so one succeeds and another using the old token fails; the failing call runs `clearCookies` and can sign the user out even though one refresh succeeded.
- **Practical fix:**
  1. In `refresh`, load the internal identity and reject inactive or missing accounts before `setCookies`; clear cookies on rejection.
  2. In `http.ts`, coalesce refresh calls with one shared in-flight promise.
  3. Consider a short grace window for a rotated refresh token if Supabase does not support reuse, or return 401 without clearing cookies when another refresh may have won (for example compare tokens).

### M3 — Break-glass guard does not enforce `break_glass.request` (latent)

- **Severity:** Medium (latent: no route currently uses `@BreakGlassEligible`)
- **Affected files:** `apps/api/src/modules/rbac/permissions.guard.ts`, `apps/api/src/modules/audit/break-glass.service.ts`, `apps/api/src/common/decorators/break-glass.decorator.ts`.
- **Root cause:** When a required permission is missing and the route is `@BreakGlassEligible(permission)` with an `x-break-glass-reason` header, the guard creates a grant and returns `true`. It never checks that the caller has `break_glass.request`, which the service comment says is required. `BreakGlassService` also runs outside RLS (`this.prisma.$transaction`), so the `break_glass_grants` insert policy (which requires `break_glass.request`) is not enforced. A search found no controller using `@BreakGlassEligible`, so this path is currently unreachable; adding the decorator later would open an unintended self-grant path.
- **Practical fix:**
  1. In `PermissionsGuard`, require `hasPermission(user.permissions, "break_glass.request")` before creating a grant.
  2. Restrict `permissionKey` to the exact missing permission and verify the grant is used only on the eligible route.
  3. Write the grant inside `withRlsContext(user.id, …)` so the RLS policy is a second check.
  4. Add tests for allowed, missing `break_glass.request`, short reason and expired grant.

### M4 — Legacy HS256 token errors become 500 instead of 401

- **Severity:** Medium
- **Affected files:** `apps/api/src/modules/auth/token-verifier.service.ts`, `apps/api/src/common/errors/all-exceptions.filter.ts`.
- **Root cause:** The asymmetric JWKS branch catches `jwtVerify` errors and throws `AppException.invalidToken()`. The HS256 branch calls `jwtVerify(token, this.symmetricKey, …)` without a catch. A bad signature, expired token or claim mismatch throws a raw `jose` error. `AllExceptionsFilter` maps unknown errors to 500 `INTERNAL_ERROR` and logs a stack trace. This only affects deployments that set `SUPABASE_JWT_SECRET` (legacy projects).
- **Practical fix:** Wrap the HS256 `jwtVerify` call in the same try/catch and return `AppException.invalidToken()`. Add unit tests for expired, wrong-signature and wrong-audience tokens in both signing modes.

### M5 — No rate limiting on session, refresh or general API routes

- **Severity:** Medium
- **Affected files:** `apps/api/src/app.module.ts`, `apps/api/src/main.ts`, `apps/api/src/modules/auth/auth.controller.ts`.
- **Root cause:** No throttler module or proxy-level rate limit is configured. Supabase applies its own limits to password sign-in, but `/auth/session` and `/auth/refresh` accept token material and are public, and break-glass grant creation can be repeated by an authenticated account.
- **Practical fix:** Add `@nestjs/throttler` with a global default and stricter limits on `/auth/*` and break-glass routes; keep `trust proxy` aligned with the deployment so the client IP is correct.

### M6 — Frontend treats API outages as signed-out sessions; no route permission guard or error boundary

- **Severity:** Medium
- **Affected files:** `src/providers/auth-provider.tsx`, `src/App.tsx`, migrated pages, `src/lib/api/http.ts`.
- **Root cause:**
  - `AuthProvider` maps only `401` to "not authenticated". A `500` or network error from `/rbac/me` leaves `identity` undefined with `isLoading = false`, so `RequireAuth` redirects to `/auth` as if the session ended. The user sees a sign-in page during an API outage.
  - `RequireAuth` checks authentication only. It does not check module permissions. Permission checks exist inside migrated pages (for example `admin/users.tsx`, `patients/index.tsx`), but a signed-in user can open `/admin/users` by URL and see a permission notice/403 instead of being routed away.
  - There is no React error boundary, so any query hook that throws during render (Convex `useQuery`) blanks the root, as seen in Session 10.
- **Practical fix:** Track error state separately from unauthenticated state and show a retry card; add a route-level `RequirePermission` wrapper for protected modules; add an app-level `ErrorBoundary`.

### M7 — RLS permission helper does not support `<module>.*` wildcards used by the API

- **Severity:** Medium (latent)
- **Affected files:** `apps/api/prisma/migrations/20261225000002_rls_and_integrity/migration.sql` (`app_has_permission`), `apps/api/src/modules/rbac/permission-resolution.ts`.
- **Root cause:** `permission-resolution.ts` accepts exact keys, `<module>.*` and `*` (covered by tests). The SQL function `app_has_permission` checks only `p.key = permission_key OR p.key = '*'`. If a role permission with a module wildcard is inserted, the API guard allows the request while RLS denies the query. The seed currently expands `"*"` into explicit keys, so this does not occur with the seeded roles.
- **Practical fix:** Align both implementations: either make `app_has_permission` match wildcard keys safely, or disallow wildcard role permissions in the catalogue and add a database check that prevents storing them.

### M8 — Test coverage and test-environment isolation are weak

- **Severity:** Medium
- **Affected files:** `apps/api/test/app.e2e-spec.ts`, `apps/api/src/**/*.spec.ts`, `src/lib/api/auth.test.ts`, `apps/api/jest.config.js`, `.github/workflows/ci.yml`.
- **Root cause:**
  - API has 9 unit spec files and one e2e file with 6 checks. There are no unit tests for `AuthService`, `AuthController`, `TokenVerifier`, `UsersService`, `DepartmentsService`, `RoomsService` or `BreakGlassService`; only pure helper functions are covered.
  - The e2e file comment says database tests live in `test/rls.e2e-spec.ts`, but that file does not exist. RLS is checked only with PGlite (`npm run db:verify`), not against the real migrated PostgreSQL server.
  - Two frontend tests in `src/lib/api/auth.test.ts` fail when `.env.local` has real Supabase values, because Vitest loads `.env.local` and the tests expect empty settings. CI has no frontend test step.
- **Practical fix:** Isolate test env (Vitest `env` config or `vi.stubEnv` and clear `.env` loading for unit tests); add service/controller/token verifier tests and a real-Postgres RLS integration suite; add job steps for API e2e with migrated DB and frontend tests; remove the stale comment.

### M9 — Environment setup is undocumented/unsupported for `.env`, and server and browser settings share one file

- **Severity:** Medium
- **Affected files:** `README.md`, `apps/api/src/config/config.module.ts`, `.env.example`, `apps/api/.env.example`, `.env.local` (ignored, mode 600).
- **Root cause:**
  - `README.md` instructs `cp .env.example .env` for the API, but `AppConfigModule` reads only `process.env` directly; there is no `dotenv`, `ConfigModule.forRoot({ envFilePath })` or start script that loads `.env`. A developer following the README gets "Invalid environment configuration".
  - The repository root `.env.local` holds both public `VITE_*` values and server-only values including `DATABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Vite only exposes `VITE_*` variables, so the secret is not in the bundle today, but one mistaken `VITE_` prefix would expose it.
- **Practical fix:** Document `export`/dotenv loading for the API (or load `.env` in the API config module), keep server secrets in an API-only env file separate from Vite's `.env.local`, and add an env validation note to the README. Keep `.env*` ignored and permissions 600.

### M10 — Input validation gaps: room stats UUID and client-supplied cookie lifetime

- **Severity:** Medium
- **Affected files:** `apps/api/src/modules/departments/departments.controller.ts`, `apps/api/src/modules/auth/auth.controller.ts`.
- **Root cause:**
  - `GET /rooms/stats` accepts `departmentId` as a raw string without `@IsUUID()`. An invalid value reaches Prisma and becomes a 500 `INTERNAL_ERROR` instead of a 400 validation error.
  - `POST /auth/session` takes `expiresIn` from the request body and uses it as the access-cookie `maxAge` (60–86400 seconds). The JWT `exp` is still verified on each request, so this only lengthens the cookie, not the token validity, but the cookie lifetime should come from the verified token.
- **Practical fix:** Validate `departmentId` with `ParseUUIDPipe`/`IsUUID`, add `@MaxLength` to free-text searches, and compute the cookie max-age from the verified token `expiresAt` rather than a client field.

### L1 — Swagger is enabled outside production only by `NODE_ENV`

- **Severity:** Low
- **Affected file:** `apps/api/src/main.ts`.
- **Root cause:** `if (!config.isProduction)` enables `/api/v1/docs` for development, test and staging. Staging deployments with `NODE_ENV=development` expose the API schema.
- **Practical fix:** Gate Swagger behind an explicit `SWAGGER_ENABLED` flag or only allow it on localhost/development.

### L2 — CSRF protection relies only on SameSite=Lax

- **Severity:** Low
- **Affected files:** `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/main.ts`.
- **Root cause:** Session cookies are `SameSite=Lax`; there is no CSRF token or `Origin` check. Cross-site top-level form POST is blocked by Lax, but a compromised same-site subdomain could make credentialed requests. JSON-only endpoints and the CORS allow-list reduce exposure.
- **Practical fix:** Add an Origin/Referer allow-list check for state-changing requests and/or a CSRF token; keep `SameSite=Lax` or use `Strict` for the session cookie if navigation flow permits.

### L3 — Error details expose Prisma unique metadata

- **Severity:** Low
- **Affected file:** `apps/api/src/common/errors/all-exceptions.filter.ts`.
- **Root cause:** For `PrismaClientKnownRequestError` `P2002`, the response includes `details: exception.meta`, which can contain constraint and column names. Generic 500 handling and logging are otherwise good, and request bodies/secrets are not logged.
- **Practical fix:** Return only a stable code/message; keep Prisma meta in server logs.

### L4 — Audit rows store full patient before/after values (PHI duplication)

- **Severity:** Low
- **Affected files:** `apps/api/src/modules/patients/patients.service.ts`, `apps/api/src/modules/audit/audit.service.ts`.
- **Root cause:** Patient create/update/status/archive audit entries include the full patient object (phone, e-mail, insurance, notes, clinical fields). This is intentional before/after auditing, but it duplicates PHI for the configured 7-year retention window.
- **Practical fix:** Decide a PHI minimisation rule per field (mask or omit sensitive fields in `before`/`after`), and document the retention/access policy for `audit_logs`.

### L5 — Eager static imports of all routes cause a large bundle

- **Severity:** Low
- **Affected files:** `src/App.tsx`, `vite.config.ts`.
- **Root cause:** Every page is statically imported, including 32 legacy Convex pages. The Vite build completes but warns about a chunk above 500 kB.
- **Practical fix:** Convert migrated routes to `React.lazy`/dynamic import, and do it with the Convex migration.

### L6 — Stale README and legacy documentation

- **Severity:** Low
- **Affected files:** `README.md`, `docs/*` (selected sections).
- **Root cause:** README says the API uses `.env`, claims only departments/rooms work, and the "Getting Started" section still says the app connects to Convex on `localhost:3210` with `bun`. These do not match the current REST/Supabase implementation.
- **Practical fix:** Update README setup and current module status after each migration session.

---

## Verified strengths (no finding)

- **Prisma vs PostgreSQL:** All five migrations are applied. The only schema/DB mismatch found was `patients.chronicConditions`, fixed in Session 11 with `@map("chronic_conditions")`. A scan of every scalar camelCase field in `schema.prisma` found no other field lacking `@map`. No migration was needed.
- **Session tokens:** Supabase tokens are placed only in HTTP-only cookies by the API; `localStorage`/`sessionStorage` hold no tokens; `document.cookie` is empty. Cookie `Secure` is enforced in production by `validateEnv`.
- **JWT verification:** Asymmetric JWKS is default, issuer/audience/expiry/algorithm allow-list are checked, and HS256 is accepted only when explicitly configured.
- **RBAC:** Permission resolution is deny-by-default, DENY overrides ALLOW, permissions are read per request, and user-admin guards protect super-admin accounts and the last active super admin (also enforced by a database trigger).
- **Audit:** `audit_logs` is append-only through database triggers and revoked grants; the API records writes inside the business transaction.
- **Input validation and error contract:** Global `ValidationPipe` uses whitelist and `forbidNonWhitelisted`; the exception filter returns one stable error shape and generic 500 messages.
- **Secrets hygiene:** No `.env*` file is tracked by Git; `.env.local` is ignored (mode 600). No server secret was found in frontend code, and Vite exposes only `VITE_*` variables.

## Recommended order of work

1. Fix M1/M2 (logout/refresh reliability) and add the auth tests.
2. Wrap all business Prisma calls in `withRlsContext` or add a privileged-client boundary (H1).
3. Add a React error boundary and route permission guard; migrate legacy Convex screens (H2, M6).
4. Make web CI green and add frontend tests plus real-Postgres RLS tests (H3, M8).
5. Close the latent break-glass and wildcard-RLS gaps (M3, M7).
6. Tidy environment loading, docs and remaining Low items (M9, M10, L1–L6).
