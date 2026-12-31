/**
 * Verifies, inside one rolled-back transaction, that a user who holds only the
 * marketing role cannot read clinical/patient tables under RLS, and that the
 * public website can read published CMS pages but not drafts.
 *
 * Nothing is committed: the script always rolls back.
 * Run from apps/api: node scripts/verify-marketing-rls.mjs
 */
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const role = process.env.DB_RLS_ROLE || "gmt_app";
const SENSITIVE_TABLES = [
  "patients",
  "appointments",
  "admissions",
  "medical_records",
  "lab_orders",
  "radiology_orders",
  "prescriptions",
  "invoices",
  "payments",
  "inventory_items",
  "staff_profiles",
  "audit_logs",
  "purchase_orders",
  "purchase_order_items",
  "notifications",
];

class Rollback extends Error {}

let failed = false;

try {
  await prisma.$transaction(async (tx) => {
    // Setup as the table owner (before switching role).
    const userId = randomUUID();
    await tx.$executeRawUnsafe(
      `INSERT INTO users (id, auth_user_id, email, full_name) VALUES ($1::uuid, $2::uuid, $3, $4)`,
      userId,
      randomUUID(),
      `rls-check-${userId.slice(0, 8)}@example.invalid`,
      "RLS Check User",
    );
    const marketingRole = await tx.$queryRawUnsafe(`SELECT id FROM roles WHERE slug = 'marketing'`);
    if (marketingRole.length !== 1) throw new Error("marketing role is missing; run the seed first");
    await tx.$executeRawUnsafe(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1::uuid, $2::uuid)`,
      userId,
      marketingRole[0].id,
    );
    const slug = `rls-check-${randomUUID().slice(0, 8)}`;
    await tx.$executeRawUnsafe(
      `INSERT INTO cms_pages (slug, title, body, status) VALUES ($1, 'Published check', 'Body', 'PUBLISHED'), ($2, 'Draft check', 'Body', 'DRAFT')`,
      `${slug}-published`,
      `${slug}-draft`,
    );

    // Act as the API database role for this marketing user.
    await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`);
    await tx.$executeRawUnsafe(`SELECT set_config('app.user_id', $1, true)`, userId);

    console.log("Marketing user RLS check (rolled back at the end):");
    for (const table of SENSITIVE_TABLES) {
      const rows = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM ${table}`);
      const count = rows[0].n;
      console.log(`  ${table}: ${count} row(s) visible`);
      if (count !== 0) {
        failed = true;
        console.error(`  FAIL: marketing user can read ${count} row(s) from ${table}`);
      }
    }

    const pages = await tx.$queryRawUnsafe(
      `SELECT status, count(*)::int AS n FROM cms_pages WHERE slug LIKE $1 GROUP BY status ORDER BY status`,
      `${slug}-%`,
    );
    const visible = Object.fromEntries(pages.map((p) => [p.status, p.n]));
    console.log(`  cms_pages (check rows): PUBLISHED=${visible.PUBLISHED ?? 0}, DRAFT=${visible.DRAFT ?? 0}`);
    // Marketing staff manage the CMS, so they see drafts and published pages.
    // Anonymous visitors must see published pages only (checked below).
    if ((visible.PUBLISHED ?? 0) !== 1 || (visible.DRAFT ?? 0) !== 1) {
      failed = true;
      console.error("  FAIL: marketing user should see published pages and drafts in the CMS");
    }

    // Anonymous public visitor: no user id.
    await tx.$executeRawUnsafe(`SELECT set_config('app.user_id', '', true)`);
    const anonPages = await tx.$queryRawUnsafe(
      `SELECT status, count(*)::int AS n FROM cms_pages WHERE slug LIKE $1 GROUP BY status ORDER BY status`,
      `${slug}-%`,
    );
    const anonVisible = Object.fromEntries(anonPages.map((p) => [p.status, p.n]));
    console.log(`  cms_pages (anonymous): PUBLISHED=${anonVisible.PUBLISHED ?? 0}, DRAFT=${anonVisible.DRAFT ?? 0}`);
    if ((anonVisible.PUBLISHED ?? 0) !== 1 || (anonVisible.DRAFT ?? 0) !== 0) {
      failed = true;
      console.error("  FAIL: anonymous visitor should see only published pages");
    }
    const anonPatients = await tx.$queryRawUnsafe(`SELECT count(*)::int AS n FROM patients`);
    console.log(`  patients (anonymous): ${anonPatients[0].n} row(s) visible`);
    if (anonPatients[0].n !== 0) {
      failed = true;
      console.error("  FAIL: anonymous visitor can read patients");
    }

    throw new Rollback("done");
  }, { timeout: 30_000, maxWait: 5_000 });
} catch (error) {
  if (!(error instanceof Rollback)) {
    failed = true;
    console.error("RLS check error:", error.message);
  }
} finally {
  await prisma.$disconnect();
}

console.log(failed ? "RESULT: FAILED" : "RESULT: PASSED (all changes rolled back)");
process.exit(failed ? 1 : 0);
