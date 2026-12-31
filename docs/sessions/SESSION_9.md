# Session 9 — Live Supabase stack and environment verification (29 December 2026)

Status: **Verified** for configuration, process environment and health checks.
**Pending**: sign-in flow in the browser was not re-tested in this session.

## 1. Goal

Run the API and frontend against the real Supabase project, then verify the
saved environment configuration and restart both processes where needed.

## 2. Environment checks (values hidden)

| Variable | Result | Status |
|----------|--------|--------|
| `SUPABASE_URL` | Base URL `https://<ref>.supabase.co`, no `/rest/v1/` | Verified |
| `VITE_SUPABASE_URL` | Same base URL, no `/rest/v1/` | Verified |
| `VITE_SUPABASE_ANON_KEY` | Set, publishable key format | Verified |
| `DB_RLS_ROLE` | Equals `gmt_app` | Verified |
| `SUPABASE_SERVICE_ROLE_KEY` | Set, secret key format | Verified |
| `SUPABASE_ANON_KEY`, `DATABASE_URL` | Set | Verified |

`.env.local` holds the same values in quotes. It is ignored by Git.

## 3. Database state (earlier in this session)

- PostgreSQL 17.12 on the Supabase pooler. `public` schema started empty.
- `prisma migrate deploy` applied the 4 old migrations and one new migration,
  `20261229000001_rls_role_set_grant`, which runs `GRANT gmt_app TO CURRENT_USER`.
  No old migration or policy was edited.
- RLS: 13 tables enabled and forced, 44 policies, `gmt_app` is NOLOGIN with
  NOBYPASSRLS. With `SET LOCAL ROLE gmt_app` and no `app.user_id`, `users`
  returns 0 rows.
- Seed (idempotent upserts): 53 permissions, 12 roles, 197 role-permission
  links, 4 system settings, 1 super admin user.
- No migration, reset or data change was made in the configuration check below.

## 4. Process environment and restart

Before the restart, both processes were started at 22:39 with process-level
overrides. `.env.local` was updated at 22:55. The API process read
`process.env` only, and the Vite process was older than the saved values, so
both were restarted.

After restart:

- API PID 3504 runs `node dist/main.js` from `apps/api` with no overrides.
- Vite PID 3804 runs `npm run dev -- --port 3000` with no overrides except
  `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` for the preview hostname. Vite reads
  this variable as one host, so it must contain a single host.
- `/proc/<pid>/environ` for both processes matches the saved shell environment
  for `SUPABASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
  `DB_RLS_ROLE` and `SUPABASE_SERVICE_ROLE_KEY`.
- The API log shows no warning or error lines after start.

## 5. Health and smoke checks

| Check | Result | Status |
|-------|--------|--------|
| `GET /api/v1/health/live` | 200, `status: ok` | Verified |
| `GET /api/v1/health/ready` | 200, `database: up` | Verified |
| `GET http://127.0.0.1:3000/` | 200 | Verified |
| Preview host through Vite | 200 | Verified |
| `GET /api/v1/rbac/me` through proxy | 401 `AUTH_REQUIRED` (expected without session) | Verified |
| `POST /api/v1/auth/refresh` through proxy | 401 (expected without session) | Verified |
| API process env | Matches saved values | Verified |
| Vite process env | Matches saved values | Verified |

## 6. Not verified in this session

- Sign-in, session cookies, sign-out and reload in the browser were not re-run
  after the restart. The user signed in separately in the Browser panel.
- Protected endpoints (`/users`, `/departments`, `/rooms`, `/patients`) were not
  called with a valid session in this session.
- A restart from a plain shell without `.env.local` values is not proven,
  because the API does not load `.env.local` itself. The saved project secrets
  must be present in the process environment.

## 7. Follow-up

1. Sign in after the restart and confirm `/rbac/me` returns 200 and the cookie
   is HTTP-only.
2. Keep `SUPABASE_URL`, `DB_RLS_ROLE`, `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` saved as project secrets.
3. Do not commit `.env.local`.
