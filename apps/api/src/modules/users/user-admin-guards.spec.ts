import { AppException } from "../../common/errors/app.exception";
import {
  assertMayManageSuperAdmin,
  assertNotSelfDeactivation,
  assertNotSelfRoleChange,
  assertSuperAdminRemains,
  assertValidRoleSlugs,
  hasRole,
} from "./user-admin-guards";

function codeOf(fn: () => void): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof AppException) return error.code;
    throw error;
  }
  throw new Error("expected the guard to throw");
}

describe("user administration guards", () => {
  describe("assertMayManageSuperAdmin", () => {
    it("lets a super admin change another super admin", () => {
      expect(() =>
        assertMayManageSuperAdmin(["super_admin"], ["super_admin"], ["super_admin", "doctor"]),
      ).not.toThrow();
    });

    it("rejects a non super admin who targets a super admin", () => {
      expect(codeOf(() => assertMayManageSuperAdmin(["admin"], ["super_admin"]))).toBe(
        "SUPER_ADMIN_REQUIRED",
      );
    });

    it("rejects a non super admin who grants the super admin role", () => {
      expect(codeOf(() => assertMayManageSuperAdmin(["admin"], ["doctor"], ["super_admin"]))).toBe(
        "SUPER_ADMIN_REQUIRED",
      );
    });

    it("allows ordinary role changes between non super admins", () => {
      expect(() => assertMayManageSuperAdmin(["admin"], ["doctor"], ["nurse"])).not.toThrow();
    });
  });

  it("blocks a self role change", () => {
    expect(codeOf(() => assertNotSelfRoleChange("u1", "u1"))).toBe("SELF_ROLE_CHANGE");
    expect(() => assertNotSelfRoleChange("u1", "u2")).not.toThrow();
  });

  it("blocks self deactivation", () => {
    expect(codeOf(() => assertNotSelfDeactivation("u1", "u1"))).toBe("SELF_DEACTIVATION");
    expect(() => assertNotSelfDeactivation("u1", "u2")).not.toThrow();
  });

  it("requires at least one other active super admin", () => {
    expect(codeOf(() => assertSuperAdminRemains(0))).toBe("LAST_SUPER_ADMIN");
    expect(() => assertSuperAdminRemains(1)).not.toThrow();
  });

  it("reports every unknown role slug", () => {
    try {
      assertValidRoleSlugs(["doctor", "wizard"], ["doctor", "nurse"]);
      throw new Error("expected a failure");
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).code).toBe("UNKNOWN_ROLE");
      expect((error as AppException).details).toEqual({ unknown: ["wizard"] });
    }
  });

  it("accepts a known role set", () => {
    expect(() => assertValidRoleSlugs(["doctor", "nurse"], ["doctor", "nurse"])).not.toThrow();
  });

  it("recognises membership by exact slug", () => {
    expect(hasRole(["admin"], "super_admin")).toBe(false);
    expect(hasRole(["super_admin"], "super_admin")).toBe(true);
  });
});
