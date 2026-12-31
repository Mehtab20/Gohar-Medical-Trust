# Session 10 — Authenticated Super Admin browser test (29 December 2026)

Status: **Tested**. Some checks **FAIL**.

## 1. Goal

Test the Super Admin session in the browser: cookie, identity, reload
persistence, protected endpoints and sign-out.

## 2. Results

| Step | Result | Status |
|------|--------|--------|
| 1. Sign in through the UI | Existing session was active in the browser from the owner's earlier UI sign-in. The agent did not enter credentials again. | PASS (session active), fresh UI sign-in not repeated |
| 2. Session cookie | `gmt_session` and `gmt_session_refresh` are HTTP-only, path `/`, SameSite `Lax`. `document.cookie` is empty. Cookie is not marked `Secure`. | PASS with note |
| 3. `GET /api/v1/rbac/me` | 200. User: Super Administrator. Role: `super_admin`. 53 permissions. | PASS |
| 4. Reload persistence | After a full page reload, `/rbac/me` returned 200 with the same user and role. | PASS |
| 5. Protected endpoints | `/users` 200 (1 user), `/departments` 200 (0 rows), `/rooms` 200 (0 rows), `/patients` 500 `INTERNAL_ERROR`. | 3 PASS, 1 FAIL |
| 6. Authorized responses | 3 of 4 read endpoints returned 200 with the Super Admin session. `/patients` failed with a database column error. | PASS with exception |
| 7. Sign-out | `DELETE /api/v1/auth/session` returned 204. `/rbac/me` then returned 401. `/users`, `/departments`, `/rooms`, `/patients` all returned 401. | PASS (API sign-out, not clicked in UI) |

No record was created or changed. No credential, cookie or token was printed.

## 3. Failures and issues found

1. **`GET /api/v1/patients` returns 500.** API log:
   `The column patients.chronicConditions does not exist in the current database.`
   The migration creates `chronic_conditions` (snake case). The Prisma model
   field `chronicConditions` has no `@map("chronic_conditions")`, so Prisma
   queries the wrong column name. Not fixed in this test session.
2. **Authenticated dashboard rendered blank.** In the browser, after reload the
   page at `/dashboard` had `/api/v1/rbac/me` returning 200 but the React root
   had no children and the page text was empty. The sign-in page `/auth`
   rendered correctly after sign-out. The cause was not identified.
3. **Cookie is not `Secure`.** `AUTH_COOKIE_SECURE` is not enabled in the local
   environment, so the cookie is sent over HTTP and HTTPS without the `Secure`
   flag. This is acceptable only for local HTTP development.
4. **UI sign-out button could not be clicked in automated test** because the
   authenticated page was blank. Sign-out was tested by calling the same
   `DELETE /api/v1/auth/session` endpoint that the button calls.

## 4. Open items

1. Fix the Prisma mapping for `chronicConditions` (add `@map("chronic_conditions")`)
   and regenerate the client. This changes code, not data.
2. Find and fix the blank authenticated page.
3. Enable `AUTH_COOKIE_SECURE=true` for HTTPS deployments.
