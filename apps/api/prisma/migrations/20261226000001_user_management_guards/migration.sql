-- Guards that support the user management module.
--
-- 1. A user administrator may read role assignments (users.view), not only a
--    user administrator with users.manage. Without this the administration
--    screen showed accounts with no roles.
-- 2. The last active super admin cannot be deactivated, deleted or stripped of
--    the role, even by a direct SQL statement. This closes the lockout risk
--    that was listed as open in docs/SECURITY.md.

-- ─────────────────────────────────────────────────────────────
-- 1. Role assignment visibility
-- ─────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS user_roles_select ON user_roles;

CREATE POLICY user_roles_select ON user_roles
  FOR SELECT USING (
    user_id = app_current_user_id()
    OR app_has_permission('users.view')
    OR app_has_permission('users.manage')
    OR app_has_permission('users.assign_roles')
  );

-- ─────────────────────────────────────────────────────────────
-- 2. Last super admin guard
-- ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION guard_last_super_admin() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target_user uuid;
  losing_power boolean;
BEGIN
  IF TG_TABLE_NAME = 'user_roles' THEN
    -- The role row itself may already be gone through a cascade, so the slug
    -- is matched by id and the remaining active super admins are counted
    -- without the target user.
    target_user := OLD.user_id;
    losing_power := EXISTS (
      SELECT 1 FROM roles WHERE id = OLD.role_id AND slug = 'super_admin'
    );
  ELSE
    target_user := OLD.id;
    -- Only an account that stops being an active super admin is checked. A
    -- plain profile edit of the only super admin must stay possible.
    losing_power := OLD.is_active
      AND OLD.deleted_at IS NULL
      AND (TG_OP = 'DELETE' OR NOT NEW.is_active OR NEW.deleted_at IS NOT NULL)
      AND EXISTS (
        SELECT 1
        FROM user_roles ur
        JOIN roles r ON r.id = ur.role_id
        WHERE ur.user_id = OLD.id AND r.slug = 'super_admin'
      );
  END IF;

  -- A database with no super admin yet (fresh bootstrap) stays usable.
  IF NOT losing_power THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    JOIN users u ON u.id = ur.user_id
    WHERE r.slug = 'super_admin'
      AND u.is_active
      AND u.deleted_at IS NULL
      AND u.id <> target_user
  ) THEN
    RETURN NULL;
  END IF;

  RAISE EXCEPTION 'LAST_SUPER_ADMIN: at least one active super admin must remain (user %)', target_user
    USING ERRCODE = 'check_violation',
          HINT = 'Assign the super_admin role to another active user first.';
END;
$$;

COMMENT ON FUNCTION guard_last_super_admin() IS
  'Rejects deactivation, deletion or de-roling of the last active super admin.';

CREATE TRIGGER users_guard_last_super_admin_update
  AFTER UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION guard_last_super_admin();

CREATE TRIGGER users_guard_last_super_admin_delete
  AFTER DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION guard_last_super_admin();

CREATE TRIGGER user_roles_guard_last_super_admin
  AFTER DELETE ON user_roles
  FOR EACH ROW EXECUTE FUNCTION guard_last_super_admin();

-- A system role is part of the permission catalogue, not user data. Deleting
-- it would also erase the assignments the guard above protects.
CREATE OR REPLACE FUNCTION reject_system_role_delete() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.is_system THEN
    RAISE EXCEPTION 'SYSTEM_ROLE_PROTECTED: the role % cannot be deleted', OLD.slug
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER roles_no_delete_system
  BEFORE DELETE ON roles
  FOR EACH ROW EXECUTE FUNCTION reject_system_role_delete();
