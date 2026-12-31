# Session 15 — ADT implemented end to end (30 December 2026)

Goal: continue the Convex → REST migration from Session 14. Implement Phase 1,
ADT (Admission, Discharge and Transfer), with database constraints, RLS, REST
API, tests and screens.

## What changed

### Database (migration `20261229000002_adt`, applied)

- New tables: `beds`, `admissions`, `admission_movements`.
- New enums: `admission_type` (`INPATIENT`, `OUTPATIENT`),
  `admission_status` (`ACTIVE`, `DISCHARGED`, `CANCELLED`), `bed_status`
  (`AVAILABLE`, `OCCUPIED`, `MAINTENANCE`, `RESERVED`),
  `admission_movement_type` (`ADMIT`, `TRANSFER`, `DISCHARGE`).
- Beds: one row per physical bed, unique `(room_id, bed_code)`. Existing rooms
  get `B1..Bn` rows (the live database had no rooms).
- Admissions: unique `admission_number` (`ADM-YYYY-XXXXX`), foreign keys to
  patient, department, room, bed and users. Inpatient rows require a room and
  bed. Partial unique indexes stop two active admissions on the same bed or the
  same patient. No delete path; history stays.
- Movements: append-only timeline rows for admit, transfer and discharge.
- RLS: enabled and forced on all three tables. Read needs `adt.view`; bed
  allocation and admission/movement writes need `adt.admit`, `adt.discharge` or
  `adt.transfer`. Added `rooms_select_adt`, `rooms_update_adt`,
  `departments_select_adt` and `users_select_adt` so clinical ADT roles can work
  without wider department or user management rights. Audit insert stays
  append-only.

### API (`apps/api/src/modules/adt`)

| Method | Path | Permission |
|--------|------|------------|
| GET | `/adt/overview` | `adt.view` |
| GET | `/adt/admissions` | `adt.view` |
| GET | `/adt/admissions/:id` | `adt.view` |
| GET | `/adt/patients/:patientId/admissions` | `adt.view` |
| GET | `/adt/available-beds` | `adt.view` |
| POST | `/adt/admissions` | `adt.admit` |
| PATCH | `/adt/admissions/:id/transfer` | `adt.transfer` |
| PATCH | `/adt/admissions/:id/discharge` | `adt.discharge` |

- Every query and write runs inside `withRlsContext(actor.id, …)`.
- Admission: validates active patient, no existing active admission, active
  department, room/bed match, bed availability and optional doctor role. Claims
  the bed with a conditional `UPDATE … WHERE status = 'AVAILABLE'`, creates the
  admission, writes the `ADMIT` movement, recalculates room occupancy and
  writes the audit entry in one transaction.
- Transfer: locks the admission row with `SELECT … FOR UPDATE`, claims the new
  bed conditionally, frees the old bed, stores the new department/room/bed,
  writes the `TRANSFER` movement and recalculates both rooms.
- Discharge: locks the admission row, marks it `DISCHARGED` with time and
  summary/notes, frees the bed, writes the `DISCHARGE` movement, recalculates
  the room and audits.
- Room create/update in `RoomsService` now keeps beds in step with room
  capacity (`B1..Bn`); occupied beds beyond a reduced capacity block the change.
- API responses include patient, department, room, bed, responsible staff and
  the movement timeline. Money-like room rate stays a decimal string.

### Frontend

- New typed client `src/lib/api/adt.ts` (overview, admissions, details, patient
  history, available beds, admit, transfer, discharge).
- `src/pages/adt/index.tsx`: REST + TanStack Query. Overview cards, department
  occupancy bars, search/status/department filters, pagination, admission rows,
  expandable movement timeline, transfer form and discharge form with loading,
  empty, error, retry and permission states.
- `src/pages/patients/admit.tsx`: REST patient search, active departments,
  available bed list, inpatient/outpatient choice, expected stay, validation
  and mutation. Supports pre-selected patient from the patient chart.
- `src/pages/patients/[patientId]/index.tsx`: Admission tab now uses REST
  `getPatientAdmissions` for every patient. Shows active stay, bed/location,
  responsible staff, history, discharge summary and movement timeline. Medical
  tab still uses Convex until Phase 3.
- Sidebar: added **Wards (ADT)** with `adt.view`. Added `adt` view mapping in
  `src/lib/permissions.ts`.
- Fixed `src/lib/api/admin.ts` so `PUT /settings` sends JSON text, not an
  object.

## Verification

| Check | Result |
|-------|--------|
| `prisma validate` | Pass |
| `prisma migrate deploy` | Applied `20261229000002_adt`; 6 migrations up to date |
| Prisma generate | Pass |
| API build | Pass |
| ADT unit tests (`adt.service.spec.ts`) | 6 of 6 pass |
| DB smoke (rolled back) | Admit/movement/bed path works as Super Admin under `gmt_app` + RLS |
| DB double-booking check | Second active admission on same bed rejected (`P2002`) |
| DB RLS deny check | Random user sees 0 admissions and 0 beds |
| API health after restart | 200 |
| ADT endpoints without session | 401 (`GET` overview/admissions/beds, `POST` admissions) |
| Frontend production build | Pass |
| Browser workflow check | Not run; no signed-in session in this execution window |

Temporary rows used by the database smoke test were rolled back. No patient
data was deleted.

## In progress / next

- **Next task:** Phase 2 — Appointments. Add appointment table/migration/RLS,
  REST endpoints with conflict checks and available slots, typed client, and
  switch `appointments/index.tsx`, `appointments/new.tsx`,
  `appointments/[appointmentId].tsx` plus the patient chart Appointments tab.
- Then Phase 3 Medical Records (and remove the last Convex import from the
  patient chart), Laboratory, Radiology, Pharmacy, Billing, Inventory,
  Staff + HR, Reports, and finally remove Convex.
- The authenticated browser check of ADT is pending a signed-in Browser panel.
- `/admin/overview` staff count still waits for the Staff module.
