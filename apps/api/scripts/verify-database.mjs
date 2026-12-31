/**
 * Applies the Prisma migrations to a real PostgreSQL engine (PGlite, the WASM
 * build of PostgreSQL) and asserts the security rules that unit tests cannot
 * cover: RLS visibility, deny-by-default, explicit DENY, and append-only audit.
 *
 * This is a developer/CI check for environments without Docker. Production and
 * Supabase still need `prisma migrate deploy` against the real database, and
 * the same checks should run there once a database is available.
 *
 * Usage: npm run db:verify
 */
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const migrationsDir = fileURLToPath(new URL("../prisma/migrations", import.meta.url));
const results = [];

function check(name, fn) {
  return { name, fn };
}

async function expectError(label, fn, pattern) {
  try {
    await fn();
  } catch (error) {
    const message = String(error?.message ?? error);
    if (pattern && !message.toLowerCase().includes(pattern.toLowerCase())) {
      throw new Error(`${label}: wrong error, got "${message}"`);
    }
    return message;
  }
  throw new Error(`${label}: expected the statement to fail, but it succeeded`);
}

async function applyMigrations(db) {
  const entries = (await readdir(migrationsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const name of entries) {
    const sql = await readFile(join(migrationsDir, name, "migration.sql"), "utf8");
    await db.exec(sql);
  }
  return entries;
}

async function seedFixture(db) {
  await db.exec(`
    INSERT INTO permissions (id, key, module, action)
    VALUES
      (gen_random_uuid(), 'departments.view', 'departments', 'view'),
      (gen_random_uuid(), 'departments.manage', 'departments', 'manage'),
      (gen_random_uuid(), 'audit_logs.view', 'audit_logs', 'view'),
      (gen_random_uuid(), 'users.view', 'users', 'view'),
      (gen_random_uuid(), 'users.manage', 'users', 'manage'),
      (gen_random_uuid(), 'users.assign_roles', 'users', 'assign_roles'),
      (gen_random_uuid(), 'patients.view', 'patients', 'view'),
      (gen_random_uuid(), 'patients.create', 'patients', 'create'),
      (gen_random_uuid(), 'patients.update', 'patients', 'update'),
      (gen_random_uuid(), 'patients.delete', 'patients', 'delete');

    INSERT INTO roles (id, slug, name, rank, is_system)
    VALUES
      ('11111111-1111-1111-1111-111111111111', 'viewer', 'Viewer', 10, true),
      ('22222222-2222-2222-2222-222222222222', 'manager', 'Manager', 20, true);

    INSERT INTO role_permissions (role_id, permission_id)
    SELECT '11111111-1111-1111-1111-111111111111', id FROM permissions WHERE key = 'departments.view';
    INSERT INTO role_permissions (role_id, permission_id)
    SELECT '22222222-2222-2222-2222-222222222222', id FROM permissions
    WHERE key IN ('departments.view', 'departments.manage', 'audit_logs.view',
                  'users.view', 'users.manage', 'users.assign_roles',
                  'patients.view', 'patients.create', 'patients.update', 'patients.delete');

    INSERT INTO users (id, auth_user_id, email, full_name)
    VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', gen_random_uuid(), 'viewer@example.com', 'Viewer User'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', gen_random_uuid(), 'manager@example.com', 'Manager User');

    INSERT INTO user_roles (user_id, role_id)
    VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222');

    INSERT INTO departments (code, name)
    VALUES ('OPD', 'Outpatient'), ('SURG', 'Surgery');
  `);
}

/**
 * Runs callback as the API would: one transaction, role switch, user setting.
 * Rolls back by default; `commit: true` keeps the writes (used for audit rows,
 * which cannot be deleted afterwards).
 */
async function asUser(db, userId, callback, options = {}) {
  await db.exec("BEGIN");
  try {
    await db.exec("SET LOCAL ROLE gmt_app");
    await db.query("SELECT set_config('app.user_id', $1, true)", [userId ?? ""]);
    const result = await callback();
    await db.exec(options.commit ? "COMMIT" : "ROLLBACK");
    return result;
  } catch (error) {
    await db.exec("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

const viewerId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const managerId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

async function main() {
  const db = new PGlite();

  const applied = await applyMigrations(db);
  await seedFixture(db);

  const suite = [
    check("migrations apply in order", async () => {
      if (applied.length < 3) throw new Error(`expected 3 migrations, found ${applied.length}`);
    }),

    check("a user with departments.view sees departments", async () => {
      const rows = await asUser(db, viewerId, () => db.query("SELECT code FROM departments ORDER BY code"));
      if (rows.rows.length !== 2) throw new Error(`expected 2 rows, got ${rows.rows.length}`);
    }),

    check("a user without departments.view sees no departments", async () => {
      await db.exec(`DELETE FROM role_permissions WHERE permission_id = (SELECT id FROM permissions WHERE key = 'departments.view')`);
      const rows = await asUser(db, managerId, () => db.query("SELECT 1 FROM departments"));
      await db.exec(`
        INSERT INTO role_permissions (role_id, permission_id)
        SELECT '22222222-2222-2222-2222-222222222222', id FROM permissions WHERE key = 'departments.view';
        INSERT INTO role_permissions (role_id, permission_id)
        SELECT '11111111-1111-1111-1111-111111111111', id FROM permissions WHERE key = 'departments.view';
      `);
      if (rows.rows.length !== 0) throw new Error(`expected no rows, got ${rows.rows.length}`);
    }),

    check("a user with departments.manage can insert", async () => {
      const inserted = await asUser(db, managerId, () =>
        db.query("INSERT INTO departments (code, name) VALUES ('LAB', 'Laboratory') RETURNING code"),
      );
      if (inserted.rows[0]?.code !== "LAB") throw new Error("insert did not return the row");
    }),

    check("a user with only departments.view cannot insert", async () => {
      await expectError(
        "viewer insert",
        () => asUser(db, viewerId, () => db.query("INSERT INTO departments (code, name) VALUES ('X1', 'Denied')")),
        "row-level security",
      );
    }),

    check("no session setting means no rows (deny by default)", async () => {
      const rows = await asUser(db, null, () => db.query("SELECT 1 FROM departments"));
      if (rows.rows.length !== 0) throw new Error(`expected no rows, got ${rows.rows.length}`);
    }),

    check("an explicit DENY removes a role grant", async () => {
      await db.exec(`
        INSERT INTO user_permission_overrides (user_id, permission_id, effect)
        SELECT '${managerId}', id, 'DENY' FROM permissions WHERE key = 'departments.manage';
      `);
      const rows = await asUser(db, managerId, () => db.query("SELECT 1 FROM departments"));
      if (rows.rows.length === 0) throw new Error("deny also removed read access");
      await expectError(
        "denied insert",
        () => asUser(db, managerId, () => db.query("INSERT INTO departments (code, name) VALUES ('X2', 'Denied')")),
        "row-level security",
      );
      await db.exec(`DELETE FROM user_permission_overrides WHERE user_id = '${managerId}'`);
    }),

    check("audit rows are append-only", async () => {
      await asUser(
        db,
        managerId,
        () =>
          db.query(
            `INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id)
             VALUES ($1, 'departments.create', 'departments', 'X')`,
            [managerId],
          ),
        { commit: true },
      );
      const inserted = await db.query("SELECT count(*)::int AS n FROM audit_logs");
      if (inserted.rows[0].n === 0) throw new Error("the audit insert did not commit");
      await expectError(
        "audit update",
        () => db.exec("UPDATE audit_logs SET action = 'tampered'"),
        "append-only",
      );
      await expectError("audit delete", () => db.exec("DELETE FROM audit_logs"), "append-only");
      await expectError("audit truncate", () => db.exec("TRUNCATE audit_logs"), "append-only");
    }),

    check("a user cannot forge an audit actor", async () => {
      await expectError(
        "forged actor",
        () =>
          asUser(db, viewerId, () =>
            db.query(
              `INSERT INTO audit_logs (actor_user_id, action, resource_type)
               VALUES ($1, 'departments.create', 'departments')`,
              [managerId],
            ),
          ),
        "row-level security",
      );
    }),

    check("audit rows are not visible without audit_logs.view", async () => {
      const managerRows = await asUser(db, managerId, () => db.query("SELECT 1 FROM audit_logs"));
      const viewerRows = await asUser(db, viewerId, () => db.query("SELECT 1 FROM audit_logs"));
      if (managerRows.rows.length === 0) throw new Error("manager should see audit rows");
      if (viewerRows.rows.length !== 0) throw new Error("viewer must not see audit rows");
    }),

    check("room occupancy cannot exceed capacity", async () => {
      const dept = await db.query("SELECT id FROM departments WHERE code = 'OPD'");
      await expectError(
        "capacity check",
        () =>
          db.query(
            `INSERT INTO rooms (code, name, department_id, capacity, occupied_beds)
             VALUES ('R1', 'Room 1', $1, 1, 2)`,
            [dept.rows[0].id],
          ),
        "occupancy_within_capacity",
      );
    }),

    check("e-mail addresses must be lower case", async () => {
      await expectError(
        "email check",
        () =>
          db.query(
            `INSERT INTO users (auth_user_id, email, full_name)
             VALUES (gen_random_uuid(), 'Upper@example.com', 'Upper Case')`,
          ),
        "email_is_lowercase",
      );
    }),

    check("a user administrator sees role assignments of other users", async () => {
      const rows = await asUser(db, managerId, () =>
        db.query("SELECT role_id FROM user_roles WHERE user_id <> $1", [managerId]),
      );
      if (rows.rows.length === 0) {
        throw new Error("user_roles_select hid the roles of other users from a users.view holder");
      }
    }),

    check("a user without users.manage cannot create a user", async () => {
      await expectError(
        "viewer insert user",
        () =>
          asUser(db, viewerId, () =>
            db.query(
              `INSERT INTO users (auth_user_id, email, full_name)
               VALUES (gen_random_uuid(), 'denied@example.com', 'Denied User')`,
            ),
          ),
        "row-level security",
      );
    }),

    check("a user with users.manage can create a user", async () => {
      const inserted = await asUser(db, managerId, () =>
        db.query(
          `INSERT INTO users (auth_user_id, email, full_name, staff_number)
           VALUES (gen_random_uuid(), 'new.staff@example.com', 'New Staff', 'EMP-1')
           RETURNING email`,
        ),
      );
      if (inserted.rows[0]?.email !== "new.staff@example.com") {
        throw new Error("the user insert did not return the row");
      }
    }),

    check("the database keeps at least one active super admin", async () => {
      await db.exec(`
        INSERT INTO roles (id, slug, name, rank, is_system)
        VALUES ('33333333-3333-3333-3333-333333333333', 'super_admin', 'Super Administrator', 100, true);

        INSERT INTO users (id, auth_user_id, email, full_name)
        VALUES
          ('cccccccc-cccc-cccc-cccc-cccccccccccc', gen_random_uuid(), 'sa.one@example.com', 'SA One'),
          ('dddddddd-dddd-dddd-dddd-dddddddddddd', gen_random_uuid(), 'sa.two@example.com', 'SA Two');

        INSERT INTO user_roles (user_id, role_id)
        VALUES
          ('cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333'),
          ('dddddddd-dddd-dddd-dddd-dddddddddddd', '33333333-3333-3333-3333-333333333333');
      `);

      // Two super admins: removing one role is allowed.
      await db.exec("DELETE FROM user_roles WHERE user_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'");

      // One super admin left: the role cannot be removed.
      await expectError(
        "remove last super admin role",
        () => db.exec("DELETE FROM user_roles WHERE user_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'"),
        "LAST_SUPER_ADMIN",
      );

      // The account cannot be deactivated or deleted while it is the last one.
      await expectError(
        "deactivate last super admin",
        () => db.exec("UPDATE users SET is_active = false WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'"),
        "LAST_SUPER_ADMIN",
      );
      await expectError(
        "delete last super admin",
        () => db.exec("DELETE FROM users WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'"),
        "LAST_SUPER_ADMIN",
      );

      // With a second super admin back, an ordinary deactivation passes.
      await db.exec(`
        INSERT INTO user_roles (user_id, role_id)
        VALUES ('cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333');
        UPDATE users SET is_active = false WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
      `);
    }),

    check("patient rows need patients.view", async () => {
      await asUser(
        db,
        managerId,
        () =>
          db.query(
            `INSERT INTO patients (medical_record_number, first_name, last_name, date_of_birth, gender, phone)
             VALUES ('GMT-2026-12345', 'Ayesha', 'Khan', '1992-04-11', 'FEMALE', '03001234567')`,
          ),
        { commit: true },
      );
      const denied = await asUser(db, viewerId, () => db.query("SELECT 1 FROM patients"));
      if (denied.rows.length !== 0) {
        throw new Error("patients_select showed rows to a user without patients.view");
      }
      const allowed = await asUser(db, managerId, () => db.query("SELECT 1 FROM patients"));
      if (allowed.rows.length !== 1) {
        throw new Error(`expected 1 patient for a patients.view holder, got ${allowed.rows.length}`);
      }
    }),

    check("patient insert needs patients.create", async () => {
      await expectError(
        "viewer insert patient",
        () =>
          asUser(db, viewerId, () =>
            db.query(
              `INSERT INTO patients (medical_record_number, first_name, last_name, date_of_birth, gender, phone)
               VALUES ('GMT-2026-54321', 'Bilal', 'Khan', '1988-01-02', 'MALE', '03007654321')`,
            ),
          ),
        "row-level security",
      );
    }),

    check("a patient record needs the GMT-YYYY-XXXXX number", async () => {
      await expectError(
        "mrn format check",
        () =>
          asUser(db, managerId, () =>
            db.query(
              `INSERT INTO patients (medical_record_number, first_name, last_name, date_of_birth, gender, phone)
               VALUES ('BAD-1', 'Sara', 'Ali', '1990-06-06', 'FEMALE', '03001112223')`,
            ),
          ),
        "patients_mrn_format",
      );
    }),
  ];

  let failed = 0;
  for (const item of suite) {
    try {
      await item.fn();
      results.push(`  PASS  ${item.name}`);
    } catch (error) {
      failed += 1;
      results.push(`  FAIL  ${item.name}\n        ${error instanceof Error ? error.message : error}`);
    }
  }

  await db.close();

  console.log("\nDatabase verification (PGlite / PostgreSQL):\n");
  console.log(results.join("\n"));
  console.log(`\n${suite.length - failed}/${suite.length} checks passed\n`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("Database verification crashed:", error);
  process.exitCode = 1;
});
