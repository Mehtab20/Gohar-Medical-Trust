-- Session 22: appointments workflow statuses, booking metadata and doctor
-- availability configuration. Forward-only. Existing appointment rows are kept;
-- the legacy SCHEDULED status maps to PENDING_CONFIRMATION.

-- 1. Extend the appointment status enum with new workflow states.
ALTER TABLE appointments ALTER COLUMN status DROP DEFAULT;
DROP INDEX IF EXISTS appointments_active_doctor_time_key;

CREATE TYPE appointment_status_new AS ENUM (
  'REQUESTED',
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
  'RESCHEDULED'
);

ALTER TABLE appointments ALTER COLUMN status TYPE appointment_status_new USING (
  CASE WHEN status::text = 'SCHEDULED' THEN 'PENDING_CONFIRMATION' ELSE status::text END
)::appointment_status_new;

ALTER TABLE appointment_status_logs ALTER COLUMN status TYPE appointment_status_new USING (
  CASE WHEN status::text = 'SCHEDULED' THEN 'PENDING_CONFIRMATION' ELSE status::text END
)::appointment_status_new;

DROP TYPE appointment_status;
ALTER TYPE appointment_status_new RENAME TO appointment_status;
ALTER TABLE appointments ALTER COLUMN status SET DEFAULT 'PENDING_CONFIRMATION';

-- 2. Booking source.
CREATE TYPE appointment_source AS ENUM ('RECEPTION', 'PHONE', 'ONLINE', 'WALK_IN', 'REFERRAL', 'OTHER');

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS booking_source appointment_source NOT NULL DEFAULT 'RECEPTION',
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS reschedule_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by_id UUID,
  ADD COLUMN IF NOT EXISTS updated_by_id UUID;

ALTER TABLE appointments
  ADD CONSTRAINT appointments_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT appointments_updated_by_id_fkey FOREIGN KEY (updated_by_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS appointments_booking_source_idx ON appointments(booking_source);
CREATE INDEX IF NOT EXISTS appointments_created_by_id_idx ON appointments(created_by_id);

-- Conflict guard: one active appointment per doctor, date and start time.
-- Overlapping-but-different times are blocked by the API under a per-doctor
-- day advisory lock (see AppointmentsService).
CREATE UNIQUE INDEX IF NOT EXISTS appointments_active_doctor_time_key
  ON appointments (doctor_id, scheduled_date, start_time, end_time)
  WHERE status IN ('REQUESTED', 'PENDING_CONFIRMATION', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'RESCHEDULED');

-- 3. Doctor availability. Nothing is seeded: each doctor's schedule is set
-- through the appointments.manage_schedule permission.
CREATE TABLE IF NOT EXISTS doctor_schedules (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL,
  day_of_week SMALLINT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  slot_minutes INTEGER NOT NULL DEFAULT 30,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by_id UUID,
  updated_by_id UUID,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT doctor_schedules_pkey PRIMARY KEY (id),
  CONSTRAINT doctor_schedules_day_of_week_check CHECK (day_of_week BETWEEN 0 AND 6),
  CONSTRAINT doctor_schedules_time_check CHECK (start_time < end_time),
  CONSTRAINT doctor_schedules_slot_minutes_check CHECK (slot_minutes BETWEEN 5 AND 240)
);

CREATE TABLE IF NOT EXISTS doctor_schedule_breaks (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  label TEXT,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT doctor_schedule_breaks_pkey PRIMARY KEY (id),
  CONSTRAINT doctor_schedule_breaks_time_check CHECK (start_time < end_time)
);

CREATE TABLE IF NOT EXISTS doctor_time_off (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL,
  date DATE NOT NULL,
  start_time TEXT,
  end_time TEXT,
  reason TEXT,
  created_by_id UUID,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT doctor_time_off_pkey PRIMARY KEY (id),
  CONSTRAINT doctor_time_off_range_check CHECK (
    (start_time IS NULL AND end_time IS NULL) OR
    (start_time IS NOT NULL AND end_time IS NOT NULL AND start_time < end_time)
  )
);

CREATE INDEX IF NOT EXISTS doctor_schedules_doctor_id_day_of_week_idx ON doctor_schedules(doctor_id, day_of_week);
CREATE INDEX IF NOT EXISTS doctor_schedule_breaks_schedule_id_idx ON doctor_schedule_breaks(schedule_id);
CREATE INDEX IF NOT EXISTS doctor_time_off_doctor_id_date_idx ON doctor_time_off(doctor_id, date);

ALTER TABLE doctor_schedules
  ADD CONSTRAINT doctor_schedules_doctor_id_fkey FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE doctor_schedule_breaks
  ADD CONSTRAINT doctor_schedule_breaks_schedule_id_fkey FOREIGN KEY (schedule_id) REFERENCES doctor_schedules(id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE doctor_time_off
  ADD CONSTRAINT doctor_time_off_doctor_id_fkey FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE;

DROP TRIGGER IF EXISTS doctor_schedules_set_updated_at ON doctor_schedules;
CREATE TRIGGER doctor_schedules_set_updated_at BEFORE UPDATE ON doctor_schedules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. Row Level Security for the new tables.
ALTER TABLE doctor_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_schedules FORCE ROW LEVEL SECURITY;
ALTER TABLE doctor_schedule_breaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_schedule_breaks FORCE ROW LEVEL SECURITY;
ALTER TABLE doctor_time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_time_off FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS doctor_schedules_select ON doctor_schedules;
CREATE POLICY doctor_schedules_select ON doctor_schedules
  FOR SELECT USING (app_has_permission('appointments.view') OR app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_schedules_insert ON doctor_schedules;
CREATE POLICY doctor_schedules_insert ON doctor_schedules
  FOR INSERT WITH CHECK (app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_schedules_update ON doctor_schedules;
CREATE POLICY doctor_schedules_update ON doctor_schedules
  FOR UPDATE USING (app_has_permission('appointments.manage_schedule'))
  WITH CHECK (app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_schedules_delete ON doctor_schedules;
CREATE POLICY doctor_schedules_delete ON doctor_schedules
  FOR DELETE USING (app_has_permission('appointments.manage_schedule'));

DROP POLICY IF EXISTS doctor_schedule_breaks_select ON doctor_schedule_breaks;
CREATE POLICY doctor_schedule_breaks_select ON doctor_schedule_breaks
  FOR SELECT USING (app_has_permission('appointments.view') OR app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_schedule_breaks_insert ON doctor_schedule_breaks;
CREATE POLICY doctor_schedule_breaks_insert ON doctor_schedule_breaks
  FOR INSERT WITH CHECK (app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_schedule_breaks_update ON doctor_schedule_breaks;
CREATE POLICY doctor_schedule_breaks_update ON doctor_schedule_breaks
  FOR UPDATE USING (app_has_permission('appointments.manage_schedule'))
  WITH CHECK (app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_schedule_breaks_delete ON doctor_schedule_breaks;
CREATE POLICY doctor_schedule_breaks_delete ON doctor_schedule_breaks
  FOR DELETE USING (app_has_permission('appointments.manage_schedule'));

DROP POLICY IF EXISTS doctor_time_off_select ON doctor_time_off;
CREATE POLICY doctor_time_off_select ON doctor_time_off
  FOR SELECT USING (app_has_permission('appointments.view') OR app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_time_off_insert ON doctor_time_off;
CREATE POLICY doctor_time_off_insert ON doctor_time_off
  FOR INSERT WITH CHECK (app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_time_off_update ON doctor_time_off;
CREATE POLICY doctor_time_off_update ON doctor_time_off
  FOR UPDATE USING (app_has_permission('appointments.manage_schedule'))
  WITH CHECK (app_has_permission('appointments.manage_schedule'));
DROP POLICY IF EXISTS doctor_time_off_delete ON doctor_time_off;
CREATE POLICY doctor_time_off_delete ON doctor_time_off
  FOR DELETE USING (app_has_permission('appointments.manage_schedule'));

-- 5. Widen appointment policies for the new workflow permissions.
DROP POLICY IF EXISTS appointments_update ON appointments;
CREATE POLICY appointments_update ON appointments
  FOR UPDATE USING (
    app_has_permission('appointments.update') OR
    app_has_permission('appointments.confirm') OR
    app_has_permission('appointments.cancel') OR
    app_has_permission('appointments.reschedule') OR
    app_has_permission('appointments.checkin') OR
    app_has_permission('appointments.complete')
  )
  WITH CHECK (
    app_has_permission('appointments.update') OR
    app_has_permission('appointments.confirm') OR
    app_has_permission('appointments.cancel') OR
    app_has_permission('appointments.reschedule') OR
    app_has_permission('appointments.checkin') OR
    app_has_permission('appointments.complete')
  );

DROP POLICY IF EXISTS appointment_status_logs_insert ON appointment_status_logs;
CREATE POLICY appointment_status_logs_insert ON appointment_status_logs
  FOR INSERT WITH CHECK (
    app_has_permission('appointments.create') OR
    app_has_permission('appointments.update') OR
    app_has_permission('appointments.confirm') OR
    app_has_permission('appointments.cancel') OR
    app_has_permission('appointments.reschedule') OR
    app_has_permission('appointments.checkin') OR
    app_has_permission('appointments.complete')
  );

-- Appointment staff may notify the assigned doctor. The insert runs without
-- RETURNING so the sender never reads the recipient's notification row.
DROP POLICY IF EXISTS notifications_insert_appointments ON notifications;
CREATE POLICY notifications_insert_appointments ON notifications
  FOR INSERT WITH CHECK (
    app_has_permission('appointments.create') OR
    app_has_permission('appointments.update') OR
    app_has_permission('appointments.confirm') OR
    app_has_permission('appointments.cancel') OR
    app_has_permission('appointments.reschedule') OR
    app_has_permission('appointments.checkin') OR
    app_has_permission('appointments.complete')
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON doctor_schedules, doctor_schedule_breaks, doctor_time_off TO gmt_app;
