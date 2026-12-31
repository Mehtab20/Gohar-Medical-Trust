-- Forward-only, idempotent. The appointments tables, base RLS policies and
-- conflict index were applied earlier in session 16; this migration records
-- them in migration history and adds the supporting read/write policies that
-- appointment roles need.

-- Staff names and departments must be visible to roles with appointments.view
-- without giving them the wider users.view or departments.view permissions.
DROP POLICY IF EXISTS users_select_appointments ON users;
CREATE POLICY users_select_appointments ON users
  FOR SELECT USING (app_has_permission('appointments.view'));

DROP POLICY IF EXISTS departments_select_appointments ON departments;
CREATE POLICY departments_select_appointments ON departments
  FOR SELECT USING (app_has_permission('appointments.view'));

-- A status log row is written by booking, status update, check-in and cancel.
DROP POLICY IF EXISTS appointment_status_logs_insert ON appointment_status_logs;
CREATE POLICY appointment_status_logs_insert ON appointment_status_logs
  FOR INSERT WITH CHECK (
    app_has_permission('appointments.create') OR
    app_has_permission('appointments.update') OR
    app_has_permission('appointments.cancel')
  );

-- Partial unique index that blocks two active appointments for the same doctor
-- at the same date and time.
CREATE UNIQUE INDEX IF NOT EXISTS appointments_active_doctor_time_key
  ON appointments (doctor_id, scheduled_date, start_time, end_time)
  WHERE status IN ('SCHEDULED', 'CONFIRMED', 'IN_PROGRESS');

GRANT SELECT, INSERT, UPDATE, DELETE ON appointments, appointment_status_logs TO gmt_app;
