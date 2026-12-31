import { AppException } from "../../common/errors/app.exception";

export const SUPER_ADMIN_ROLE_SLUG = "super_admin";

export function hasRole(roleSlugs: readonly string[], slug: string): boolean {
  return roleSlugs.includes(slug);
}

/**
 * A non super admin must not touch a super admin account, and must not grant
 * or remove the super admin role. Without this rule a hospital administrator
 * could promote themselves and bypass every other control.
 */
export function assertMayManageSuperAdmin(
  actorRoleSlugs: readonly string[],
  targetRoleSlugs: readonly string[],
  requestedRoleSlugs: readonly string[] = [],
): void {
  const touchesSuperAdmin =
    hasRole(targetRoleSlugs, SUPER_ADMIN_ROLE_SLUG) || hasRole(requestedRoleSlugs, SUPER_ADMIN_ROLE_SLUG);
  if (touchesSuperAdmin && !hasRole(actorRoleSlugs, SUPER_ADMIN_ROLE_SLUG)) {
    throw AppException.forbidden(
      "Only a super administrator can change a super administrator account",
      "SUPER_ADMIN_REQUIRED",
    );
  }
}

/** Nobody changes their own role set: it is an escalation path otherwise. */
export function assertNotSelfRoleChange(actorId: string, targetId: string): void {
  if (actorId === targetId) {
    throw AppException.conflict(
      "SELF_ROLE_CHANGE",
      "You cannot change your own roles. Ask another administrator.",
    );
  }
}

export function assertNotSelfDeactivation(actorId: string, targetId: string): void {
  if (actorId === targetId) {
    throw AppException.conflict("SELF_DEACTIVATION", "You cannot deactivate your own account");
  }
}

/**
 * Called with the number of other active super admins after the change.
 * Zero means the hospital would be locked out of platform administration.
 */
export function assertSuperAdminRemains(otherActiveSuperAdmins: number): void {
  if (otherActiveSuperAdmins < 1) {
    throw AppException.conflict(
      "LAST_SUPER_ADMIN",
      "At least one active super administrator must remain. Assign the role to another active user first.",
    );
  }
}

export function assertValidRoleSlugs(slugs: readonly string[], known: readonly string[]): void {
  const unknown = slugs.filter((slug) => !known.includes(slug));
  if (unknown.length > 0) {
    throw AppException.unprocessable("UNKNOWN_ROLE", "One or more roles do not exist", { unknown });
  }
}
