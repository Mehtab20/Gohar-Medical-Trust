/**
 * Idempotent seed: permissions, roles, role assignments and baseline settings.
 *
 * Safe to run more than once. It never deletes rows and never creates a login.
 * The first super admin is promoted only when BOOTSTRAP_SUPERADMIN_EMAIL and
 * BOOTSTRAP_SUPERADMIN_AUTH_ID are both set; the password is managed by
 * Supabase Auth, not by this script.
 */
import { PrismaClient, type Prisma } from "@prisma/client";
import { PERMISSIONS, ROLES } from "../src/modules/rbac/permissions.catalog";

const prisma = new PrismaClient();

async function seedPermissions(): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const permission of PERMISSIONS) {
    const row = await prisma.permission.upsert({
      where: { key: permission.key },
      update: { module: permission.module, description: permission.description },
      create: {
        key: permission.key,
        module: permission.module,
        action: permission.key.split(".").slice(1).join("."),
        description: permission.description,
      },
      select: { id: true, key: true },
    });
    ids.set(row.key, row.id);
  }
  return ids;
}

async function seedRoles(permissionIds: Map<string, string>): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const allKeys = PERMISSIONS.map((permission) => permission.key);

  for (const role of ROLES) {
    const row = await prisma.role.upsert({
      where: { slug: role.slug },
      update: { name: role.name, description: role.description, rank: role.rank, isSystem: true },
      create: {
        slug: role.slug,
        name: role.name,
        description: role.description,
        rank: role.rank,
        isSystem: true,
      },
      select: { id: true, slug: true },
    });
    ids.set(row.slug, row.id);

    const keys = role.permissions === "*" ? allKeys : role.permissions;
    for (const key of keys) {
      const permissionId = permissionIds.get(key);
      if (!permissionId) {
        throw new Error(`Role ${role.slug} references unknown permission ${key}`);
      }
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: row.id, permissionId } },
        update: {},
        create: { roleId: row.id, permissionId },
      });
    }
  }

  return ids;
}

async function seedSettings(): Promise<void> {
  const defaults: Array<{ key: string; value: Prisma.InputJsonValue; description: string }> = [
    {
      key: "hospital.profile",
      value: {
        name: "Gohar Hospital & Trust",
        address: "Totalai, Tehsil Khudukhel, District Buner, Khyber Pakhtunkhwa, Pakistan",
        phone: "",
        email: "",
      },
      description: "Hospital identity used on documents and reports",
    },
    { key: "billing.currency", value: "PKR", description: "ISO 4217 currency code" },
    {
      key: "audit.retention_days",
      value: 2555,
      description: "Audit retention in days (7 years). Shorter values need owner approval",
    },
    {
      key: "adt.require_admission_note",
      value: true,
      description: "Block admission without a clinical note",
    },
  ];

  for (const setting of defaults) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: { description: setting.description },
      create: setting,
    });
  }
}

async function bootstrapSuperAdmin(roleIds: Map<string, string>): Promise<void> {
  const email = process.env.BOOTSTRAP_SUPERADMIN_EMAIL?.trim().toLowerCase();
  const authUserId = process.env.BOOTSTRAP_SUPERADMIN_AUTH_ID?.trim();
  if (!email && !authUserId) {
    console.log("Seed: no bootstrap super admin requested (both env values are empty).");
    return;
  }
  if (!email || !authUserId) {
    throw new Error(
      "Seed: set BOOTSTRAP_SUPERADMIN_EMAIL and BOOTSTRAP_SUPERADMIN_AUTH_ID together, or neither.",
    );
  }

  const superAdminId = roleIds.get("super_admin");
  if (!superAdminId) throw new Error("Seed: super_admin role is missing");

  const user = await prisma.user.upsert({
    where: { email },
    update: { authUserId, isActive: true, deletedAt: null },
    create: {
      authUserId,
      email,
      fullName: process.env.BOOTSTRAP_SUPERADMIN_NAME?.trim() || "Super Administrator",
    },
    select: { id: true, email: true },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: superAdminId } },
    update: {},
    create: { userId: user.id, roleId: superAdminId },
  });

  console.log(`Seed: super admin ready for ${user.email}`);
}

async function main(): Promise<void> {
  const permissionIds = await seedPermissions();
  const roleIds = await seedRoles(permissionIds);
  await seedSettings();
  await bootstrapSuperAdmin(roleIds);

  const [permissionCount, roleCount, assignmentCount] = await Promise.all([
    prisma.permission.count(),
    prisma.role.count(),
    prisma.rolePermission.count(),
  ]);
  console.log(
    `Seed complete: ${permissionCount} permissions, ${roleCount} roles, ${assignmentCount} role-permission links.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
