# Database — ADT migration

Migration: `apps/api/prisma/migrations/20261229000002_adt/migration.sql`
Applied: 30 December 2026. Forward-only.

## Objects

- Enums: `admission_type`, `admission_status`, `bed_status`,
  `admission_movement_type`.
- Tables: `beds`, `admissions`, `admission_movements`.
- Indexes: room/status on beds; patient/status, department/status, room/status,
  bed/status, status/date on admissions; movement admission/time and time.
- Unique indexes:
  - `admissions_active_bed_unique` (active bed only)
  - `admissions_active_patient_unique` (one active stay per patient)
  - `beds_room_code_unique`
  - `admissions_admission_number_key`
- Check constraints: admission number format, inpatient requires room+bed,
  bed requires room, discharge/expected dates not before admission date, bed
  code not blank, movement from/to room+bed pairing.
- Triggers: `set_updated_at` on `beds` and `admissions`.
- RLS: enabled and forced on the three tables. Policies grant read with
  `adt.view`, writes with `adt.admit`/`adt.discharge`/`adt.transfer`; existing
  `rooms`, `departments`, `users` policies extended with ADT read/update
  policies. Grants to `gmt_app` added explicitly.

## Verification

- `prisma migrate status`: 6 migrations, schema up to date.
- Rolled-back smoke test under `SET LOCAL ROLE gmt_app`:
  - Super Admin insert flow succeeded.
  - Second active admission on the same bed failed with unique violation P2002.
  - Random user id saw 0 admission and 0 bed rows.
