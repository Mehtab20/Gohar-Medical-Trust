-- Allow the connected database user to switch to the RLS role `gmt_app`.
--
-- 20261225000002_rls_and_integrity creates `gmt_app`. On PostgreSQL 16+ the
-- creator of a role gets the ADMIN option on it, but not the SET option.
-- Without SET, `SET LOCAL ROLE gmt_app` inside the API transaction fails with
-- "permission denied to set role" (SQLSTATE 42501) on a hosted PostgreSQL
-- such as Supabase, where the connection user is not a superuser.
--
-- The migration user is the one that runs the API queries, so it gets SET.
-- `gmt_app` stays NOLOGIN and NOBYPASSRLS. This does not change any policy.

GRANT gmt_app TO CURRENT_USER;
