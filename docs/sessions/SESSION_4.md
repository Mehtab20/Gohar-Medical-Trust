# Session 4 — 26 December 2026 — Admin users frontend

## Goal

Connect the existing Admin Users screen to the NestJS REST API. Replace its
Convex query and mutations with TanStack Query and authenticated REST calls.
Keep the current layout, cards, table and form style.

## Status

**Implemented**, **Tested** (frontend unit tests), **Verified** (build).
Runtime against a live API is **Blocked** (no API session, database or Supabase
project in this environment).

## 1. What changed

### REST client

| File | Content |
|------|---------|
| `src/lib/api/http.ts` | One `apiRequest` helper. Sends `credentials: "include"`, parses JSON, maps the API error contract to `ApiError`, and turns network failures into a safe message. No token is read from or written to browser storage. |
| `src/lib/api/users.ts` | Typed calls for `GET /users`, `POST /users`, `PATCH /users/:id`, `PUT /users/:id/roles`, `POST /users/:id/deactivate`, `POST /users/:id/reactivate`, `GET /rbac/me` and `GET /rbac/roles`. |
| `src/lib/api/query-client.ts` | Shared QueryClient. 4xx errors are not retried. |
| `src/lib/validation/users.ts` | Form checks and mappers: name length, email shape, 30-character phone and staff number, at least one role, trimmed values. |

### TanStack Query

- `src/main.tsx` now wraps the app in `QueryClientProvider`.
- `vite.config.ts` proxies `/api` to `http://localhost:8080` in development.
- `VITE_API_URL` is typed in `src/vite-env.d.ts`. The default base path is
  `/api/v1`.

### Admin Users screen

`src/pages/admin/users.tsx` now uses REST only:

- loads the caller from `/rbac/me`, then uses the server permissions
  `users.view`, `users.manage` and `users.assign_roles` for the screen actions;
- loads roles from `/rbac/roles` and falls back to the local role list if that
  request fails;
- lists users from `/users` with server-side search and pagination;
- creates a user with validated form values;
- changes a role from the table, or replaces the whole role set in the edit
  dialog;
- activates and deactivates an account;
- shows loading, empty, permission and error states;
- disables self role changes, self deactivation, and changes to another super
  administrator unless the caller is a super administrator;
- does not offer `super_admin` as a new role to a non-super administrator.

`src/components/admin/user-edit-dialog.tsx` adds profile editing (full name,
phone, staff number, MFA policy flag), multi-role assignment, field validation,
a busy state and a form-level API error.

The visual design stays on the existing `Card`, `DataTable`, `Input`,
`NativeSelect`, `StatusBadge`, `Button` and `SearchInput` components.

## 2. Tests added

`npm test` (Vitest):

| File | Tests |
|------|-------|
| `src/lib/api/http.test.ts` | 6 |
| `src/lib/api/users.test.ts` | 5 |
| `src/lib/validation/users.test.ts` | 6 |
| **Total** | **17** |

The tests cover the session cookie and JSON request, the API error mapping,
204 responses, network failure messages, list query building, create payload,
deactivate endpoint, permission check, role label fallback, and form validation
and mapping.

## 3. Checks run

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test` | **17 of 17 pass**, 3 files |
| Production build | `npm run build` | Pass |
| Typecheck of changed files | `npx tsc --noEmit` then filter changed paths | No errors in the changed paths |
| Full repository typecheck | `npx tsc --noEmit` | **Fail**: 156 log lines, all in older files such as `src/pages/admin/audit-log.tsx`, `src/pages/staff/index.tsx` and other unchanged pages |
| Root lint | `npm run lint` | **Blocked**: the repository has no root `eslint.config.*` file |
| Lint of changed files | `npx eslint --config apps/api/eslint.config.mjs src/lib/api src/lib/validation src/components/admin src/pages/admin/users.tsx` | Pass |
| Development server | `npm run dev` | Started; see section 5 |

The full typecheck and the root lint command failed before this screen was
changed. They were not repaired here because they are outside the admin users
module and would change unrelated files.

## 4. Bugs found and fixed

1. The first test run collected the API Jest tests. Fixed with
   `vitest.config.ts`, which limits Vitest to `src/**/*.test.{ts,tsx}`.
2. The first version imported `getApiErrorMessage` from the users module, but it
   lives in the HTTP module. Fixed in the dialog and the page.

## 5. What was not verified

- No live API session was available. `/rbac/me`, `/users` and the mutations
  were not called against a running NestJS API with a database.
- No Supabase project or PostgreSQL server is available. The cookie session and
  the REST calls remain unproven end to end.
- The Admin Users screen was not viewed in a browser after the change. The
  development server can start, but the route is behind the existing Convex
  `RequireAuth` guard, which has no configured provider.
- The root `RequireAuth` and `AuthProvider` still use Convex. Moving the whole
  app to the API session is a separate task. The screen handles a 401 from
  `/rbac/me` with a sign-in message, but it cannot create the REST session.
- No browser, component or end-to-end test was run. The new tests cover the
  request layer and validation, not React rendering.

## 6. Next actions

1. Owner: create the Supabase project and save the API secrets. Run
   `prisma migrate deploy`, `npm run db:seed` and `npm run db:verify`.
2. Establish one REST session in the browser, then open `/admin/users` and
   create, edit, assign roles to, deactivate and reactivate one test account.
3. Move the frontend authentication guard to REST, or add a temporary bridge
   that calls `POST /auth/session` after Supabase sign-in.
4. Fix the root ESLint configuration and the older page type errors in a
   separate cleanup session.
5. Switch the departments and rooms screens next, following the same REST and
   TanStack Query pattern.
