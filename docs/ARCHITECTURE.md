# Architecture

Gohar Medical Trust HIMS. Last updated: 25 December 2026.

This document describes what exists now. Plans that are not built yet are marked
`Pending`.

## 1. Target shape

```
gohar-medical-trust/
├── apps/
│   ├── api/            NestJS REST API (built)
│   ├── web/            current React app — still at the repository root
│   ├── portal/         patient portal (Pending)
│   └── public-site/    public website (Pending)
├── packages/           shared contracts and UI (Pending)
├── docs/               this documentation set
├── .github/workflows/  CI
└── docker-compose.yml  local PostgreSQL
```

The React application is **not** moved yet. It stays at the root and keeps
working against Convex while modules move one by one. Moving it to `apps/web`
is a later, mechanical step so no working interface breaks during the migration.

## 2. API layering

```
HTTP request
  → helmet, CORS, JSON body parsing (Express default 100 kB limit)
  → RequestContextInterceptor      request id, IP, user agent (AsyncLocalStorage)
  → AuthenticationGuard            verify Supabase JWT, map auth id → internal user
  → PermissionsGuard               resolve permissions from the database, deny by default
  → ValidationPipe                 DTO classes (class-validator), unknown fields rejected
  → Controller                     HTTP only: parse, delegate, shape the response
  → Service                        business rules, transactions, audit
  → PrismaService.withRlsContext   one transaction + SET LOCAL ROLE + app.user_id
  → PostgreSQL                     constraints, triggers, RLS policies
  → AllExceptionsFilter            one error contract, no internal detail leaks
```

Controllers never contain authorization logic. Services never read a user id
from the request body. The permission set is always loaded from the database.

## 3. Module boundaries (built)

| Module | Path | Responsibility |
|--------|------|----------------|
| config | `src/config` | Zod-validated environment, typed config object |
| database | `src/database` | Prisma client, transaction-scoped RLS context, health ping |
| auth | `src/modules/auth` | JWKS token verification, session cookies, refresh rotation |
| rbac | `src/modules/rbac` | Permission catalogue, role matrix, resolution, guard |
| audit | `src/modules/audit` | Append-only audit trail, break-glass grants |
| departments | `src/modules/departments` | Departments and rooms (first migrated module) |
| health | `src/modules/health` | `/live` and `/ready` probes |

Modules for patients, appointments, medical records, ADT, laboratory,
radiology, pharmacy, billing, inventory, staff, HR, reports and settings are
`Pending`. They follow the departments module as the pattern: DTO, service with
`withRlsContext`, audit inside the transaction, controller with
`@RequirePermissions`.

## 4. API conventions

- Base path: `/api/v1`. Health lives under `/api/v1/health`.
- OpenAPI: `/api/v1/docs` (development and test only; not mounted in production).
- Errors: `{ statusCode, code, message, details?, requestId, timestamp, path }`.
- IDs: UUID v4 strings. Money: decimal strings with two places.
- Pagination: `page`, `pageSize` with `total`, or `limit` plus `cursor` for the audit trail.
- Dates: ISO 8601 UTC.
- Every response carries `x-request-id`; an incoming value is reused when it is well formed.

## 5. Configuration

Environment is validated once at boot by `validateEnv`, so a bad deployment
fails immediately. Production additionally refuses to start when
`AUTH_COOKIE_SECURE`, `DB_RLS_ROLE` or `SUPABASE_JWT_ISSUER` are missing.
See `apps/api/.env.example` for every variable.

## 6. Logging and observability

- Structured JSON lines (`JsonLogger`), level from `LOG_LEVEL`.
- Request id, actor, IP and user agent are attached to audit rows.
- `/health/live` never touches the database; `/health/ready` returns 503 when
  PostgreSQL is unreachable, so a load balancer stops sending traffic.
- `DB_STRICT_STARTUP=true` makes an unreachable database stop the process
  instead of starting degraded.

## 7. Deliberate non-choices

- No Redis, no message queue, no microservices. Two small scheduled jobs exist
  in the old system; `pg_cron` covers them when they are migrated.
- No second ORM. Prisma is the only data access layer; raw SQL appears only in
  migrations and in the RLS helper functions.
- No token in `localStorage`. Browser sessions use HTTP-only cookies.
- No client-trusted roles. The frontend may hide a button; the server decides.

## 8. Status

| Area | Status |
|------|--------|
| Monorepo scaffold (`apps/api`) | Implemented |
| NestJS foundation, config, logging, errors, health | Implemented, tested |
| PostgreSQL schema, migrations, seed | Implemented, migrations verified on PGlite |
| RBAC resolution, guards | Implemented, unit tested |
| RLS policies | Implemented, verified on PGlite |
| Audit trail, append-only protection | Implemented, verified on PGlite |
| Supabase Auth integration | Implemented, **not verified against a live project** |
| Departments and rooms API | Implemented, not exercised against a live database |
| Frontend switch to the REST API | Pending |
| Convex removal | Pending, blocked until module acceptance |
