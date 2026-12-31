# Security

Patient data is sensitive. This file lists what is enforced now, what is
planned, and what is a known risk. Last updated: 26 December 2026.

## 1. Controls in place

| Area | Control |
|------|---------|
| Transport | HTTPS assumed in production; `helmet` headers; CORS limited to `CORS_ORIGINS` with credentials |
| Sessions | Supabase JWT verified against JWKS; issuer, audience, expiry and algorithm checked; `none` rejected |
| Token storage | HTTP-only cookies; no token in `localStorage`; refresh token rotated |
| Cookie flags | `HttpOnly`, `SameSite=Lax`, `Secure` required in production |
| Identity | `sub` maps to an internal user; no role or permission accepted from the client |
| Authorization | Permission guard on every protected route; deny by default; permissions read from the database |
| Database | RLS policies with transaction-local identity; non-owner `NOBYPASSRLS` app role |
| Audit | Append-only `audit_logs`; triggers block UPDATE/DELETE/TRUNCATE; write privilege revoked from the app role |
| Audit content | Password, token, secret, cookie and API-key fields are stripped before storage |
| Input | DTO validation with `whitelist` and `forbidNonWhitelisted`; unknown fields rejected |
| SQL injection | Prisma parameterised queries; raw SQL only with parameters or validated identifiers |
| Errors | One error shape; stack traces and database messages never reach the client |
| Config | Validated at boot; production refuses insecure settings |
| Dependencies | Lockfile committed per app; no post-install scripts added |
| Exposure | OpenAPI mounted in development only |

## 2. Privilege escalation checks

- Role names in a JWT are ignored. Editing a token to add `role: super_admin`
  changes nothing; the user's database roles decide.
- A user cannot grant themselves a role: writing `user_roles` requires
  `users.assign_roles`, in the API and in RLS.
- An administrator cannot change their own roles (`SELF_ROLE_CHANGE`) or
  deactivate their own account (`SELF_DEACTIVATION`).
- Only a `super_admin` can grant the `super_admin` role or change a
  `super_admin` account, so a hospital administrator cannot promote themselves.
- The last active `super_admin` cannot be deactivated, deleted or stripped of
  the role. The service returns `LAST_SUPER_ADMIN`, and a database trigger
  raises the same error for direct SQL (added 26 December 2026).
- System roles cannot be deleted; a trigger rejects it.
- A user cannot forge an audit actor: the RLS insert policy requires
  `actor_user_id` to be the caller.
- A department write permission no longer implies read access, because policies
  are declared per command. This was a real defect found by the database check
  and fixed on 25 December 2026.

## 3. Known risks

| Risk | Impact | Plan |
|------|--------|------|
| No rate limiting on `/auth/session` or `/auth/refresh` | credential stuffing | Add `@nestjs/throttler` with per-IP and per-account limits, plus Supabase Auth rate limits |
| No CSRF token | state-changing request from another site | `SameSite=Lax` blocks cross-site POST cookies in current browsers; add double-submit CSRF tokens and check `Origin` before production |
| MFA required flag is stored but not enforced | privileged account takeover | Enforce `aal2` claim when `users.mfa_required` is true |
| Live Supabase project not connected | auth flow unproven | Create the project, set secrets, run the flow |
| RLS verified only on PGlite | a policy may behave differently on Supabase | Run `npm run db:verify` equivalent against the real database before go-live |
| Deactivated account keeps a valid access token until it expires | short window of access after deactivation | Service ends refresh sessions on deactivation; shorten the access token lifetime, or check `is_active` per request (the authentication guard already rejects the next request) |
| Invitation and password reset e-mail not wired yet | a new user cannot set a first password by themselves | Connect Supabase SMTP and the reset flow, or set a temporary password |
| Audit retention not enforced yet | storage growth | `pg_cron` job with the `audit.retention_days` setting |
| Service role key now used for account provisioning | full auth control if leaked | Server only, never in a client bundle; rotate on staff change. Missing key returns 503 instead of a broken account |
| No dependency audit in CI | supply chain | Add `npm audit --omit=dev` as a non-blocking report first |

## 4. Data handling rules

- Do not log request bodies. The logger records method, path, status and request id.
- Do not store PHI in audit `metadata`; use ids and field names.
- Do not put secrets in Git, in `.env.example`, in tests or in chat.
- Do not seed real patient data. Production data stays in its source system
  until a module is accepted.

## 5. Reporting

Report a suspected security issue to the hospital's IT administrator before
discussing it publicly. Do not include patient data in the report.
