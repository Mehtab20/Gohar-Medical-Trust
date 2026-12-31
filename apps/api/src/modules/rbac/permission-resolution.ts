import type { PermissionEffect } from "@prisma/client";

export interface RolePermissionRow {
  role: { slug: string };
  permission: { key: string };
}

export interface OverrideRow {
  effect: PermissionEffect;
  expiresAt: Date | null;
  permission: { key: string };
}

export interface EffectivePermissions {
  roleSlugs: string[];
  permissions: Set<string>;
  deniedKeys: string[];
  allowedOverrideKeys: string[];
}

/**
 * Pure resolution rules, kept free of database code so they can be tested:
 *  1. Role grants are combined (union).
 *  2. A user-specific DENY removes the key, even when a role or an ALLOW grants it.
 *  3. A user-specific ALLOW adds the key.
 *  4. An expired override is ignored.
 *  5. An empty result means no access. The default is deny.
 */
export function resolveEffectivePermissions(input: {
  rolePermissions: readonly RolePermissionRow[];
  overrides: readonly OverrideRow[];
  now?: Date;
}): EffectivePermissions {
  const now = input.now ?? new Date();
  const roleSlugs = new Set<string>();
  const granted = new Set<string>();

  for (const row of input.rolePermissions) {
    roleSlugs.add(row.role.slug);
    granted.add(row.permission.key);
  }

  const deniedKeys: string[] = [];
  const allowedOverrideKeys: string[] = [];
  const activeOverrides = input.overrides.filter(
    (o) => o.expiresAt === null || o.expiresAt.getTime() > now.getTime(),
  );

  const denied = new Set<string>();
  for (const override of activeOverrides) {
    if (override.effect === "DENY") {
      denied.add(override.permission.key);
      deniedKeys.push(override.permission.key);
    }
  }

  // DENY wins even when an ALLOW exists for the same key, in any order.
  for (const override of activeOverrides) {
    if (override.effect === "ALLOW" && !denied.has(override.permission.key)) {
      granted.add(override.permission.key);
      allowedOverrideKeys.push(override.permission.key);
    }
  }

  for (const key of denied) {
    granted.delete(key);
  }

  return {
    roleSlugs: [...roleSlugs].sort(),
    permissions: granted,
    deniedKeys,
    allowedOverrideKeys,
  };
}

/** Exact key, `<module>.*` or `*`. */
export function permissionMatches(granted: string, required: string): boolean {
  if (granted === "*" || granted === required) return true;
  if (granted.endsWith(".*")) {
    const modulePrefix = granted.slice(0, -2);
    return required.startsWith(`${modulePrefix}.`);
  }
  return false;
}

export function hasPermission(granted: ReadonlySet<string>, required: string): boolean {
  for (const key of granted) {
    if (permissionMatches(key, required)) return true;
  }
  return false;
}

export function hasEveryPermission(granted: ReadonlySet<string>, required: readonly string[]): boolean {
  return required.every((key) => hasPermission(granted, key));
}

export function hasAnyPermission(granted: ReadonlySet<string>, required: readonly string[]): boolean {
  return required.length === 0 || required.some((key) => hasPermission(granted, key));
}
