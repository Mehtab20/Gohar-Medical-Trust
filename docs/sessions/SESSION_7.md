# Session 7 — Patients API

Date: 26 December 2026
Branch: `freebuff/49d265f6a59de753ae3c5976`

## 1. Goal

Build the REST module for patients, so the largest clinical module can move off
Convex.

## 2. What changed

### Database

- `apps/api/prisma/schema.prisma`: adds `Patient`, `PatientGender` and
  `PatientStatus`. Address and emergency contact are columns, not JSON, so each
  field can be indexed and audited.
- `apps/api/prisma/migrations/20261226000002_patients/migration.sql`:
  - table with a unique `medical_record_number`;
  - checks: MRN must match `GMT-YYYY-XXXXX`, blood group must be one of the
    eight groups, date of birth cannot be in the future;
  - indexes on name, phone, status, registration date and `deleted_at`;
  - RLS: read needs `patients.view`, insert needs `patients.create`, update
    needs `patients.update`, delete needs `patients.delete`;
  - a grant to `gmt_app`.

### API

- `GET /patients` with search (MRN, first name, last name, phone), status
  filter and pagination.
- `GET /patients/:id`, `POST /patients`, `PATCH /patients/:id`,
  `PATCH /patients/:id/status`, `DELETE /patients/:id` (soft delete).
- Every call runs inside the RLS transaction. Every write appends an audit row:
  `patients.create`, `patients.update`, `patients.status`, `patients.archive`.
- The MRN generator keeps the old `GMT-YYYY-XXXXX` format and retries on a
  unique clash.
- Validation: required name, date of birth in `YYYY-MM-DD`, known gender, known
  blood group, phone length, nested address and emergency contact.

### Tests

- `patient-mrn.spec.ts` (4 tests).
- `patient.dto.spec.ts` (6 tests).
- `patients.service.spec.ts` (7 tests with a mock Prisma client): MRN retry,
  the six-attempt limit, one audit row per write, archived rows hidden from the
  list, archive sets `INACTIVE` and a date, a missing patient gives 404.
- `scripts/verify-database.mjs` gains 3 database checks: patient rows need
  `patients.view`, insert needs `patients.create`, and the MRN format check
  rejects a bad number.

## 3. Checks run

| Check | Command | Result |
|-------|---------|--------|
| Prisma schema | `npx prisma validate` | Valid |
| API typecheck | `npm run typecheck` | Pass |
| API unit tests | `npx jest` | **60 of 60 pass**, 9 suites |
| API lint (changed files) | `npx eslint src/modules/patients src/app.module.ts` | Pass |
| Database checks | `npm run db:verify` | **19 of 19 pass** on PGlite |

The database checks apply the new migration to a real PostgreSQL engine
(PGlite). They do not replace a run on Supabase.

## 4. Not verified

- No request reached the API. There is no API process and no live database.
- The endpoints have no HTTP-level test yet. The e2e suite covers the
  foundation only.
- Convex still holds the patient screens. The frontend is not switched yet.

## 5. Next actions

1. Switch the patient screens to the REST API (list, register, edit, detail).
2. Map the old Convex IDs into `legacy_convex_id` during data migration.
3. Add an HTTP test for one patient workflow once a database is available.
