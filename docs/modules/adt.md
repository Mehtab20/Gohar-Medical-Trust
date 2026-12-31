# ADT module (Admission, Discharge and Transfer)

## Data model

- `beds`: physical bed in a room. `bed_code` is `B1..Bn`; `status` is the live
  bed state (`AVAILABLE`, `OCCUPIED`, `MAINTENANCE`, `RESERVED`).
- `admissions`: one inpatient or outpatient episode. `admission_number` is
  `ADM-YYYY-XXXXX`; status is `ACTIVE`, `DISCHARGED` or `CANCELLED`.
- `admission_movements`: append-only timeline (`ADMIT`, `TRANSFER`,
  `DISCHARGE`) with from/to room and bed, staff member, time, reason and notes.

## Concurrency and integrity

- Bed claim uses conditional update (`WHERE status = 'AVAILABLE'`).
- Transfer/discharge locks the admission row with `SELECT … FOR UPDATE`.
- Partial unique indexes:
  - `admissions_active_bed_unique` on `(bed_id) WHERE status = 'ACTIVE' AND bed_id IS NOT NULL`.
  - `admissions_active_patient_unique` on `(patient_id) WHERE status = 'ACTIVE'`.
- Room `occupied_beds` and `status` are recalculated from active inpatient
  admissions in the same transaction. Beds are the source of truth.
- Room capacity edits in `RoomsService` add/deactivate `B1..Bn` rows and block
  reducing below occupied beds.

## Permissions

- Read: `adt.view`
- Admit: `adt.admit`
- Transfer: `adt.transfer`
- Discharge: `adt.discharge`

RLS policies on `beds`, `admissions`, `admission_movements`, plus ADT read
policies on `rooms`, `departments` and `users` (staff name display only; the
`/users` route still needs `users.view`).

## REST API (`/api/v1/adt`)

- `GET /overview` — bed totals, occupancy rate, active admissions split by type,
  and per-department occupancy from live beds.
- `GET /admissions?status=&departmentId=&search=&page=&pageSize=` — paginated
  list with patient, department, room, bed and staff.
- `GET /admissions/:id` — one admission with its movement timeline.
- `GET /patients/:patientId/admissions` — admission history for a patient.
- `GET /available-beds?departmentId=&roomType=` — free beds in active rooms.
- `POST /admissions` — body: `patientId`, `departmentId`, optional `roomId`,
  `bedId`, `admissionType`, `admittingDoctorId`, `diagnosis`, `notes`,
  `expectedDischargeDate`.
- `PATCH /admissions/:id/transfer` — body: `newBedId`, optional `reason`,
  `notes`.
- `PATCH /admissions/:id/discharge` — body: optional `dischargeSummary`,
  `dischargeNotes`.

Every write adds an audit row in the same transaction.

## Tests and checks

- `apps/api/src/modules/adt/adt.service.spec.ts` — 6 unit tests.
- Database smoke test (rolled back) verified RLS success path, double-booking
  rejection and zero-row visibility for an unprivileged user.
- Frontend build passes. Signed-in browser check is pending.

## Known gaps

- No separate bed maintenance endpoint yet; room maintenance status exists.
- Admission timeline is shown inline in Ward Overview and the patient chart.
- Attachments and clinical notes belong to Medical Records (Phase 3).
