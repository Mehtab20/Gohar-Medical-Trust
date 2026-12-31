-- ADT module: physical beds, admissions and the admission movement timeline.
--
-- Forward-only. Creates new tables, enums, indexes, constraints and RLS
-- policies. It does not touch existing rows except to add one bed row per
-- existing room capacity slot (`B1..Bn`) so occupancy is tracked per bed.

CREATE TYPE admission_type AS ENUM ('INPATIENT', 'OUTPATIENT');
CREATE TYPE admission_status AS ENUM ('ACTIVE', 'DISCHARGED', 'CANCELLED');
CREATE TYPE bed_status AS ENUM ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'RESERVED');
CREATE TYPE admission_movement_type AS ENUM ('ADMIT', 'TRANSFER', 'DISCHARGE');

CREATE TABLE beds (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id           uuid NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  bed_code          text NOT NULL,
  status            bed_status NOT NULL DEFAULT 'AVAILABLE',
  is_active         boolean NOT NULL DEFAULT true,
  notes             text,
  legacy_convex_id  text UNIQUE,
  created_at        timestamptz(6) NOT NULL DEFAULT now(),
  updated_at        timestamptz(6) NOT NULL DEFAULT now(),

  CONSTRAINT beds_code_not_blank CHECK (length(btrim(bed_code)) > 0),
  CONSTRAINT beds_room_code_unique UNIQUE (room_id, bed_code)
);

CREATE INDEX beds_room_status_idx ON beds (room_id, status);
CREATE INDEX beds_status_idx ON beds (status);

CREATE TABLE admissions (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_number         text NOT NULL UNIQUE,
  patient_id               uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  department_id            uuid NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  room_id                  uuid REFERENCES rooms(id) ON DELETE RESTRICT,
  bed_id                   uuid REFERENCES beds(id) ON DELETE RESTRICT,
  admission_type           admission_type NOT NULL DEFAULT 'INPATIENT',
  status                   admission_status NOT NULL DEFAULT 'ACTIVE',
  diagnosis                text,
  notes                    text,
  admitting_doctor_id      uuid REFERENCES users(id) ON DELETE SET NULL,
  admitted_by_id           uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  admission_date           timestamptz(6) NOT NULL DEFAULT now(),
  expected_discharge_date  timestamptz(6),
  actual_discharge_date    timestamptz(6),
  discharge_summary        text,
  discharge_notes          text,
  legacy_convex_id         text UNIQUE,
  created_at               timestamptz(6) NOT NULL DEFAULT now(),
  updated_at               timestamptz(6) NOT NULL DEFAULT now(),

  CONSTRAINT admissions_number_format CHECK (admission_number ~ '^ADM-[0-9]{4}-[0-9]{5}$'),
  CONSTRAINT admissions_inpatient_has_bed CHECK (
    admission_type <> 'INPATIENT' OR (room_id IS NOT NULL AND bed_id IS NOT NULL)
  ),
  CONSTRAINT admissions_bed_has_room CHECK (
    (bed_id IS NULL AND room_id IS NULL) OR (bed_id IS NOT NULL AND room_id IS NOT NULL)
  ),
  CONSTRAINT admissions_expected_after_admission CHECK (
    expected_discharge_date IS NULL OR expected_discharge_date >= admission_date
  ),
  CONSTRAINT admissions_discharge_after_admission CHECK (
    actual_discharge_date IS NULL OR actual_discharge_date >= admission_date
  )
);

CREATE INDEX admissions_patient_status_idx ON admissions (patient_id, status);
CREATE INDEX admissions_department_status_idx ON admissions (department_id, status);
CREATE INDEX admissions_room_status_idx ON admissions (room_id, status);
CREATE INDEX admissions_bed_status_idx ON admissions (bed_id, status);
CREATE INDEX admissions_status_date_idx ON admissions (status, admission_date DESC);

-- A bed can hold only one active admission, and a patient can have only one
-- active admission. These two partial unique indexes are the last line of
-- defence against double booking.
CREATE UNIQUE INDEX admissions_active_bed_unique
  ON admissions (bed_id) WHERE status = 'ACTIVE' AND bed_id IS NOT NULL;
CREATE UNIQUE INDEX admissions_active_patient_unique
  ON admissions (patient_id) WHERE status = 'ACTIVE';

CREATE TABLE admission_movements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_id    uuid NOT NULL REFERENCES admissions(id) ON DELETE RESTRICT,
  movement_type   admission_movement_type NOT NULL,
  from_room_id    uuid REFERENCES rooms(id) ON DELETE RESTRICT,
  from_bed_id     uuid REFERENCES beds(id) ON DELETE RESTRICT,
  to_room_id      uuid REFERENCES rooms(id) ON DELETE RESTRICT,
  to_bed_id       uuid REFERENCES beds(id) ON DELETE RESTRICT,
  performed_by_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  occurred_at     timestamptz(6) NOT NULL DEFAULT now(),
  reason          text,
  notes           text,
  created_at      timestamptz(6) NOT NULL DEFAULT now(),

  CONSTRAINT admission_movements_from_room_bed CHECK (
    (from_bed_id IS NULL AND from_room_id IS NULL) OR (from_bed_id IS NOT NULL AND from_room_id IS NOT NULL)
  ),
  CONSTRAINT admission_movements_to_room_bed CHECK (
    (to_bed_id IS NULL AND to_room_id IS NULL) OR (to_bed_id IS NOT NULL AND to_room_id IS NOT NULL)
  )
);

CREATE INDEX admission_movements_admission_idx ON admission_movements (admission_id, occurred_at);
CREATE INDEX admission_movements_occurred_idx ON admission_movements (occurred_at DESC);

COMMENT ON TABLE beds IS 'Physical bed in a room. Status is the live bed state.';
COMMENT ON TABLE admissions IS 'One inpatient or outpatient stay. Active rows are unique per patient and per bed.';
COMMENT ON TABLE admission_movements IS 'Append-only ADT timeline: admit, transfer and discharge events.';

-- Existing rooms get one bed row per capacity slot. No room rows exist yet in
-- the live database, so this is safe and idempotent.
INSERT INTO beds (room_id, bed_code)
SELECT r.id, 'B' || gs.n
FROM rooms r
CROSS JOIN LATERAL generate_series(1, r.capacity) AS gs(n)
WHERE r.deleted_at IS NULL
ON CONFLICT (room_id, bed_code) DO NOTHING;

-- ─────────────────────────────────────────────────────────────
-- Updated-at triggers
-- ─────────────────────────────────────────────────────────────

CREATE TRIGGER beds_set_updated_at BEFORE UPDATE ON beds
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER admissions_set_updated_at BEFORE UPDATE ON admissions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────

ALTER TABLE beds ENABLE ROW LEVEL SECURITY;
ALTER TABLE beds FORCE ROW LEVEL SECURITY;
ALTER TABLE admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE admissions FORCE ROW LEVEL SECURITY;
ALTER TABLE admission_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE admission_movements FORCE ROW LEVEL SECURITY;

-- Rooms/departments must be visible to ADT roles (doctor, nurse, warden)
-- without granting the wider department management permission.
CREATE POLICY rooms_select_adt ON rooms
  FOR SELECT USING (app_has_permission('adt.view'));

CREATE POLICY rooms_update_adt ON rooms
  FOR UPDATE USING (
    app_has_permission('adt.admit') OR
    app_has_permission('adt.discharge') OR
    app_has_permission('adt.transfer')
  )
  WITH CHECK (
    app_has_permission('adt.admit') OR
    app_has_permission('adt.discharge') OR
    app_has_permission('adt.transfer')
  );

CREATE POLICY departments_select_adt ON departments
  FOR SELECT USING (app_has_permission('adt.view'));

-- Staff names are shown for responsible staff. The REST layer selects only
-- id, full name and staff number, and still guards /users with users.view.
CREATE POLICY users_select_adt ON users
  FOR SELECT USING (app_has_permission('adt.view'));

CREATE POLICY beds_select ON beds
  FOR SELECT USING (
    app_has_permission('adt.view') OR
    app_has_permission('departments.view') OR
    app_has_permission('departments.manage')
  );

CREATE POLICY beds_insert ON beds
  FOR INSERT WITH CHECK (app_has_permission('departments.manage'));

CREATE POLICY beds_update ON beds
  FOR UPDATE USING (
    app_has_permission('departments.manage') OR
    app_has_permission('adt.admit') OR
    app_has_permission('adt.discharge') OR
    app_has_permission('adt.transfer')
  )
  WITH CHECK (
    app_has_permission('departments.manage') OR
    app_has_permission('adt.admit') OR
    app_has_permission('adt.discharge') OR
    app_has_permission('adt.transfer')
  );

CREATE POLICY beds_delete ON beds
  FOR DELETE USING (app_has_permission('departments.manage'));

CREATE POLICY admissions_select ON admissions
  FOR SELECT USING (app_has_permission('adt.view'));

CREATE POLICY admissions_insert ON admissions
  FOR INSERT WITH CHECK (app_has_permission('adt.admit'));

CREATE POLICY admissions_update ON admissions
  FOR UPDATE USING (
    app_has_permission('adt.admit') OR
    app_has_permission('adt.discharge') OR
    app_has_permission('adt.transfer')
  )
  WITH CHECK (
    app_has_permission('adt.admit') OR
    app_has_permission('adt.discharge') OR
    app_has_permission('adt.transfer')
  );

CREATE POLICY admission_movements_select ON admission_movements
  FOR SELECT USING (app_has_permission('adt.view'));

CREATE POLICY admission_movements_insert ON admission_movements
  FOR INSERT WITH CHECK (
    app_has_permission('adt.admit') OR
    app_has_permission('adt.discharge') OR
    app_has_permission('adt.transfer')
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON beds, admissions, admission_movements TO gmt_app;
