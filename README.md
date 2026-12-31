# 🏥 Gohar Medical Trust — Hospital Management System

> A modern, AI-powered Hospital Management System for **Gohar Hospital & Trust Totalai Buner** — transforming a community hospital in Khyber Pakhtunkhwa into a digitally-empowered healthcare facility.

## About the Hospital

Gohar Hospital & Trust is a 24/7 community hospital in **Totalai, Tehsil Khudukhel, District Buner, Khyber Pakhtunkhwa, Pakistan**. Founded in **2019** by **Dr. Gohar Yousafzai** (General Surgeon), it serves the Buner and surrounding districts with:

- **8+** expert doctors across multiple specialties
- **1,675+** happy patients served
- **90%** positive feedback rate
- **24/7** emergency services
- **Free consultation** offered to all patients

### Departments
General Surgery | OPD | Emergency (24/7) | Gynecology/Obstetrics | Laboratory/Pathology | Cardiology | General Medicine | Pharmacy | Radiology/Imaging

## Technology Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 18 + TypeScript + Vite |
| **UI Components** | shadcn/ui + Tailwind CSS |
| **Animation** | Framer Motion |
| **Target backend** | NestJS REST API (`apps/api`, `/api/v1`) |
| **Target database** | Supabase PostgreSQL + Prisma |
| **Target auth** | Supabase Auth (JWT verified by the API), RBAC + row level security |
| **Current backend** | Convex — still serves the React app until each module is migrated |
| **Package Manager** | npm |

> Migration in progress. The React application still reads and writes through
> Convex so nothing breaks. The new API is built module by module; a module is
> switched only after its tests pass. See [`docs/MIGRATION_STATUS.md`](./docs/MIGRATION_STATUS.md).

## Project Status

### ✅ Foundation
- [x] Vite + React + TypeScript, Tailwind medical theme, shadcn/ui primitives
- [x] Convex backend with 22 tables (schema, indexes, validation)
- [x] RBAC permission system (10 roles × 13 modules), server-enforced
- [x] App shell (responsive sidebar + topbar), route guards, 404 page
- [x] Dashboard with live KPIs and audit activity feed

### ✅ Clinical modules
- [x] Patients — registration, MRN, search, detail, edit
- [x] Departments, rooms and beds
- [x] Appointments — week calendar, slot picker, conflict checks
- [x] ADT — admit, discharge, transfer, ward overview
- [x] Medical records (EHR) — SOAP notes, vitals, confidentiality
- [x] Laboratory — orders, sample collection, results
- [x] Radiology — orders, scan recording, radiologist reports
- [x] Pharmacy — prescriptions, dispensing, stock deduction

### ✅ Operations modules
- [x] Billing — invoices, payments, insurance claims
- [x] Inventory — stock, movements, suppliers, low-stock and expiry alerts
- [x] Staff directory — profiles, credentials, employment details
- [x] HR — shift rota and attendance
- [x] Reports — operational, financial and clinical analytics
- [x] Admin — users and roles, hospital settings, audit log

### ⚠️ Before first run
- Deploy the Convex functions to your deployment (`npx convex deploy`).
- Configure an auth provider in Convex. The app reads the signed-in identity from `ctx.auth`; without a provider, sign-in cannot start.
- Run `convex/_generated` codegen (`npx convex codegen`) after the deployment is linked.

## Documentation

| Document | Description |
|----------|-------------|
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Technical architecture, schema, API planning |
| [`AI_CONTEXT.md`](./AI_CONTEXT.md) | Product vision, user personas, UX decisions, roadmap |
| [`AUDIT.md`](./AUDIT.md) | Repository audit and architecture assessment (25 Dec 2026) |
| [`MIGRATION_PLAN.md`](./MIGRATION_PLAN.md) | Detailed Convex → Supabase/NestJS plan (approved) |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Current API architecture and request lifecycle |
| [`docs/DATABASE_DESIGN.md`](./docs/DATABASE_DESIGN.md) | Schema, constraints, RLS model, migrations |
| [`docs/AUTHENTICATION.md`](./docs/AUTHENTICATION.md) | Supabase Auth flow, cookies, provisioning |
| [`docs/RBAC.md`](./docs/RBAC.md) | Roles, permissions, guards, break-glass |
| [`docs/API_CONTRACTS.md`](./docs/API_CONTRACTS.md) | Endpoint list with permissions |
| [`docs/SECURITY.md`](./docs/SECURITY.md) | Controls, threats and known risks |
| [`docs/MIGRATION_STATUS.md`](./docs/MIGRATION_STATUS.md) | Module-by-module migration state |
| [`docs/TESTING_STRATEGY.md`](./docs/TESTING_STRATEGY.md) | Test layers and actual results |
| [`docs/WORK_LOG.md`](./docs/WORK_LOG.md) | Step-by-step record of every work session |

## Backend API (new)

The NestJS API lives in `apps/api` and is independent of the React app:

```bash
cd apps/api
npm install
cp .env.example .env          # set DATABASE_URL and the SUPABASE_* values
docker compose -f ../../docker-compose.yml up -d   # local PostgreSQL
npm run prisma:migrate && npm run db:seed
npm run start:dev             # http://localhost:8080/api/v1/health/live
```

What works today: environment validation, structured logging, one error
contract, health probes, Supabase JWT verification, HTTP-only cookie sessions,
53-permission RBAC with 12 roles, an append-only audit trail, break-glass
access, and departments and rooms endpoints.

Checks (all executed on 25 December 2026): typecheck, lint, 28 unit tests,
6 end-to-end tests, 12 database and RLS checks, and a production build.
Not yet verified: a live Supabase project and a live PostgreSQL database.

## Getting Started

```bash
bun install
bun run dev
```

The app connects to Convex on `http://127.0.0.1:3210` (local dev) — no account needed.

---

*Built on Freebuff Cloud · React + Convex + shadcn/ui · Gohar Medical Trust*
