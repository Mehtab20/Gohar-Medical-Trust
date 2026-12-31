-- Row Level Security, integrity guards and database-level audit protection.
--
-- How the API uses this:
--   1. NestJS opens one transaction per request (PrismaService.withRlsContext).
--   2. It runs `SET LOCAL ROLE gmt_app` (DB_RLS_ROLE), so policies apply even
--      when the connection user owns the schema.
--   3. It runs `SELECT set_config('app.user_id', <uuid>, true)`, which is
--      transaction-local and therefore safe with a connection pool.
--
-- A query outside that transaction has no app.user_id and sees no rows.

-- ─────────────────────────────────────────────────────────────
-- Helper functions
-- ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

COMMENT ON FUNCTION app_current_user_id() IS
  'Internal user id of the current transaction. Empty outside an API transaction.';

-- Permission lookup used by RLS policies. SECURITY DEFINER lets the check read
-- the RBAC tables without needing a policy on them for every row read.
CREATE OR REPLACE FUNCTION app_has_permission(permission_key text) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM role_permissions rp
    JOIN user_roles ur ON ur.role_id = rp.role_id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = app_current_user_id()
      AND (p.key = permission_key OR p.key = '*')
      AND NOT EXISTS (
        SELECT 1
        FROM user_permission_overrides o
        JOIN permissions op ON op.id = o.permission_id
        WHERE o.user_id = ur.user_id
          AND op.key = permission_key
          AND o.effect = 'DENY'
          AND (o.expires_at IS NULL OR o.expires_at > now())
      )
  )
  OR EXISTS (
    SELECT 1
    FROM user_permission_overrides o
    JOIN permissions op ON op.id = o.permission_id
    WHERE o.user_id = app_current_user_id()
      AND op.key = permission_key
      AND o.effect = 'ALLOW'
      AND (o.expires_at IS NULL OR o.expires_at > now())
  );
$$;

COMMENT ON FUNCTION app_has_permission(text) IS
  'True when the transaction user holds the permission. DENY overrides ALLOW.';

CREATE OR REPLACE FUNCTION app_is_authenticated() RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT app_current_user_id() IS NOT NULL;
$$;

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions FORCE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_permission_overrides FORCE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments FORCE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE break_glass_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE break_glass_grants FORCE ROW LEVEL SECURITY;
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_settings FORCE ROW LEVEL SECURITY;

-- users: read your own row, or any row with users.view.
CREATE POLICY users_select_self_or_admin ON users
  FOR SELECT USING (id = app_current_user_id() OR app_has_permission('users.view'));

CREATE POLICY users_insert_manage ON users
  FOR INSERT WITH CHECK (app_has_permission('users.manage'));

CREATE POLICY users_update_self_or_manage ON users
  FOR UPDATE USING (id = app_current_user_id() OR app_has_permission('users.manage'))
  WITH CHECK (id = app_current_user_id() OR app_has_permission('users.manage'));

CREATE POLICY users_delete_manage ON users
  FOR DELETE USING (app_has_permission('users.manage'));

-- RBAC tables: self visibility, management needs a permission.
CREATE POLICY user_roles_select ON user_roles
  FOR SELECT USING (user_id = app_current_user_id() OR app_has_permission('users.manage'));

-- Write policies are split per command on purpose: a `FOR ALL` policy would
-- also allow SELECT, so a write permission would silently imply read access.
CREATE POLICY user_roles_insert ON user_roles
  FOR INSERT WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY user_roles_update ON user_roles
  FOR UPDATE USING (app_has_permission('users.assign_roles'))
  WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY user_roles_delete ON user_roles
  FOR DELETE USING (app_has_permission('users.assign_roles'));

CREATE POLICY user_overrides_select ON user_permission_overrides
  FOR SELECT USING (user_id = app_current_user_id() OR app_has_permission('users.manage'));

CREATE POLICY user_overrides_insert ON user_permission_overrides
  FOR INSERT WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY user_overrides_update ON user_permission_overrides
  FOR UPDATE USING (app_has_permission('users.assign_roles'))
  WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY user_overrides_delete ON user_permission_overrides
  FOR DELETE USING (app_has_permission('users.assign_roles'));

-- The role and permission catalogue is readable by any authenticated user so
-- the UI can explain permissions. Writes need role management.
CREATE POLICY roles_select ON roles
  FOR SELECT USING (app_is_authenticated());

CREATE POLICY roles_insert ON roles
  FOR INSERT WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY roles_update ON roles
  FOR UPDATE USING (app_has_permission('users.assign_roles'))
  WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY roles_delete ON roles
  FOR DELETE USING (app_has_permission('users.assign_roles'));

CREATE POLICY permissions_select ON permissions
  FOR SELECT USING (app_is_authenticated());

CREATE POLICY permissions_insert ON permissions
  FOR INSERT WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY permissions_update ON permissions
  FOR UPDATE USING (app_has_permission('users.assign_roles'))
  WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY permissions_delete ON permissions
  FOR DELETE USING (app_has_permission('users.assign_roles'));

CREATE POLICY role_permissions_select ON role_permissions
  FOR SELECT USING (app_is_authenticated());

CREATE POLICY role_permissions_insert ON role_permissions
  FOR INSERT WITH CHECK (app_has_permission('users.assign_roles'));
CREATE POLICY role_permissions_delete ON role_permissions
  FOR DELETE USING (app_has_permission('users.assign_roles'));

-- Hospital structure.
CREATE POLICY departments_select ON departments
  FOR SELECT USING (app_has_permission('departments.view'));

CREATE POLICY departments_insert ON departments
  FOR INSERT WITH CHECK (app_has_permission('departments.manage'));
CREATE POLICY departments_update ON departments
  FOR UPDATE USING (app_has_permission('departments.manage'))
  WITH CHECK (app_has_permission('departments.manage'));
CREATE POLICY departments_delete ON departments
  FOR DELETE USING (app_has_permission('departments.manage'));

CREATE POLICY rooms_select ON rooms
  FOR SELECT USING (app_has_permission('departments.view'));

CREATE POLICY rooms_insert ON rooms
  FOR INSERT WITH CHECK (app_has_permission('departments.manage'));
CREATE POLICY rooms_update ON rooms
  FOR UPDATE USING (app_has_permission('departments.manage'))
  WITH CHECK (app_has_permission('departments.manage'));
CREATE POLICY rooms_delete ON rooms
  FOR DELETE USING (app_has_permission('departments.manage'));

-- Audit: append only. There is deliberately no UPDATE or DELETE policy.
CREATE POLICY audit_logs_select ON audit_logs
  FOR SELECT USING (app_has_permission('audit_logs.view'));

CREATE POLICY audit_logs_insert ON audit_logs
  FOR INSERT WITH CHECK (
    actor_user_id IS NULL OR actor_user_id = app_current_user_id()
  );

-- Break-glass: read your own grants; reviewers see all.
CREATE POLICY break_glass_select ON break_glass_grants
  FOR SELECT USING (user_id = app_current_user_id() OR app_has_permission('break_glass.review'));

CREATE POLICY break_glass_insert ON break_glass_grants
  FOR INSERT WITH CHECK (
    user_id = app_current_user_id() AND app_has_permission('break_glass.request')
  );

CREATE POLICY break_glass_review_update ON break_glass_grants
  FOR UPDATE USING (app_has_permission('break_glass.review'))
  WITH CHECK (app_has_permission('break_glass.review'));

-- System settings.
CREATE POLICY system_settings_select ON system_settings
  FOR SELECT USING (app_has_permission('system.settings.manage'));

CREATE POLICY system_settings_insert ON system_settings
  FOR INSERT WITH CHECK (app_has_permission('system.settings.manage'));
CREATE POLICY system_settings_update ON system_settings
  FOR UPDATE USING (app_has_permission('system.settings.manage'))
  WITH CHECK (app_has_permission('system.settings.manage'));
CREATE POLICY system_settings_delete ON system_settings
  FOR DELETE USING (app_has_permission('system.settings.manage'));

-- ─────────────────────────────────────────────────────────────
-- Audit protection: append-only at database level
-- ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION reject_audit_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();

CREATE TRIGGER audit_logs_no_delete
  BEFORE DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();

CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_mutation();

-- ─────────────────────────────────────────────────────────────
-- Integrity constraints that Prisma cannot express
-- ─────────────────────────────────────────────────────────────

ALTER TABLE users
  ADD CONSTRAINT users_email_is_lowercase CHECK (email = lower(email)),
  ADD CONSTRAINT users_email_shape CHECK (position('@' IN email) > 1),
  ADD CONSTRAINT users_full_name_not_blank CHECK (length(btrim(full_name)) > 0);

ALTER TABLE roles
  ADD CONSTRAINT roles_slug_format CHECK (slug ~ '^[a-z][a-z0-9_]*$');

ALTER TABLE permissions
  ADD CONSTRAINT permissions_key_format CHECK (key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$');

ALTER TABLE departments
  ADD CONSTRAINT departments_code_format CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]*$');

ALTER TABLE rooms
  ADD CONSTRAINT rooms_code_format CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]*$'),
  ADD CONSTRAINT rooms_capacity_positive CHECK (capacity > 0),
  ADD CONSTRAINT rooms_occupancy_within_capacity CHECK (occupied_beds >= 0 AND occupied_beds <= capacity),
  ADD CONSTRAINT rooms_daily_rate_not_negative CHECK (daily_rate >= 0);

ALTER TABLE break_glass_grants
  ADD CONSTRAINT break_glass_reason_length CHECK (length(btrim(reason)) >= 10),
  ADD CONSTRAINT break_glass_window CHECK (expires_at > created_at);

-- updated_at is kept correct even for direct SQL maintenance.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER roles_set_updated_at BEFORE UPDATE ON roles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER departments_set_updated_at BEFORE UPDATE ON departments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER rooms_set_updated_at BEFORE UPDATE ON rooms
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER user_overrides_set_updated_at BEFORE UPDATE ON user_permission_overrides
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER system_settings_set_updated_at BEFORE UPDATE ON system_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─────────────────────────────────────────────────────────────
-- Application role
-- ─────────────────────────────────────────────────────────────
-- The API runs as this role so policies always apply. It has no BYPASSRLS and
-- does not own the tables. A migration user (postgres, in Supabase) creates it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gmt_app') THEN
    CREATE ROLE gmt_app NOLOGIN NOINHERIT NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END;
$$;

GRANT USAGE ON SCHEMA public TO gmt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gmt_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gmt_app;

-- Remove the write privileges that the append-only rule forbids, so the
-- trigger is a second layer rather than the only one.
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM gmt_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gmt_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO gmt_app;

-- Ownership of the helper functions stays with the migration user, which is
-- required for SECURITY DEFINER to read the RBAC tables.
