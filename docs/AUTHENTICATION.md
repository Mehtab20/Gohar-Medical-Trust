# Authentication

Supabase Auth issues the identity. The NestJS API never issues passwords,
never stores one, and never trusts a claim the browser could edit.
Last updated: 25 December 2026.

## 1. Flow

```
Browser                      Supabase Auth                 NestJS API
  |  email + password  ----------->  |
  |  <---- access + refresh token ---|
  |  POST /api/v1/auth/session  ------------------------------>  verify JWT (JWKS)
  |                                                              map sub -> users row
  |  <---- Set-Cookie (HttpOnly) --------------------------------  audit "auth.session.created"
  |  GET /api/v1/... with cookies  --------------------------->  guard on every request
  |  POST /api/v1/auth/refresh  ------------------------------->  rotate refresh token
  |  DELETE /api/v1/auth/session  ----------------------------->  revoke + clear cookies
```

The browser may also send `Authorization: Bearer <access token>`; the guard
accepts either transport. Cookies are the default because no token then lives in
JavaScript or `localStorage`.

## 2. Token verification (`TokenVerifier`)

- Keys: `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, cached for 10 minutes,
  30 second cooldown after an unknown key id.
- Algorithms accepted: RS256, ES384, ES256, RS384. `none` and unknown
  algorithms are rejected before any network call.
- Claims checked: signature, `iss` (must equal the project issuer), `aud`
  (must contain `authenticated`), `exp` (with 5 second clock tolerance).
- HS256 is accepted only when `SUPABASE_JWT_SECRET` is set, for legacy projects.
  New projects use asymmetric keys and never enable it.
- `sub` is the only identity input. It maps to `users.auth_user_id`.

## 3. Identity mapping

The internal user is the security subject. A Supabase login with no matching
`users` row gets `403 ACCOUNT_NOT_PROVISIONED`. A deactivated row (`is_active =
false` or `deleted_at` set) gets `403 ACCOUNT_INACTIVE`.

Roles and permissions are never read from the token. They are loaded from the
database on each request, so a revoked role takes effect on the next request.

## 4. Cookies

| Property | Value |
|----------|-------|
| Name | `AUTH_COOKIE_NAME` (default `gmt_session`) and `<name>_refresh` |
| HttpOnly | always |
| Secure | `AUTH_COOKIE_SECURE`; production refuses to start when false |
| SameSite | `Lax` |
| Path | `/` |
| Access lifetime | token `expires_in`, normally 3600 seconds |
| Refresh lifetime | 30 days, rotated on each refresh |

`DELETE /api/v1/auth/session` also revokes the refresh token at Supabase.

## 5. Provisioning the first administrator

No credential is hardcoded. Steps for the hospital IT administrator:

1. Create the user in Supabase Auth (Dashboard → Authentication → Users).
2. Copy the user UUID.
3. Set `BOOTSTRAP_SUPERADMIN_EMAIL` and `BOOTSTRAP_SUPERADMIN_AUTH_ID`.
4. Run `npm run db:seed`.
5. Remove both variables afterwards.

Later staff accounts are created by a user manager in the app; the Supabase
service role key stays server side and is never sent to the browser.

## 6. MFA

`users.mfa_required` records the requirement. Supabase MFA (TOTP) enrolment and
the API check that the access token carries a verified `aal2` claim for those
users are **Pending**. Until that check exists, MFA cannot be claimed as
enforced.

## 7. Status

| Control | Status |
|---------|--------|
| JWKS verification with issuer/audience/expiry | Implemented |
| Algorithm allow-list, `none` rejection | Implemented, tested |
| Cookie sessions, refresh rotation | Implemented; refresh path not exercised against a live project |
| Identity mapping, inactive account rejection | Implemented |
| Session audit records | Implemented |
| MFA enforcement for privileged accounts | Pending |
| Rate limiting / brute-force lockout | Pending (see `SECURITY.md`) |
| Live Supabase project | **Not tested.** No credentials in this environment |

To verify: create a Supabase project, set the five `SUPABASE_*` variables, run
`npm run prisma:migrate && npm run db:seed`, sign in, and check
`GET /api/v1/rbac/me` returns the seeded roles.
