-- Appointment staff must be able to list active doctors (and doctors must read
-- their own schedule). The users table is already readable with appointments.view
-- (users_select_appointments), but the role links needed to find doctors were
-- hidden, so the booking form and doctor lookup returned an empty list.
-- This adds a narrow SELECT policy on user_roles only; overrides stay private.
DROP POLICY IF EXISTS user_roles_select_appointments ON user_roles;
CREATE POLICY user_roles_select_appointments ON user_roles
  FOR SELECT USING (
    app_has_permission('appointments.view') OR
    app_has_permission('appointments.manage_schedule')
  );
