import { hasEveryPermission, hasPermission, resolveEffectivePermissions } from "./permission-resolution";

const roleGrant = (slug: string, key: string) => ({ role: { slug }, permission: { key } });

describe("resolveEffectivePermissions", () => {
  it("combines the permissions of several roles", () => {
    const result = resolveEffectivePermissions({
      rolePermissions: [
        roleGrant("doctor", "patients.view"),
        roleGrant("doctor", "medical_records.create"),
        roleGrant("hr", "staff.manage"),
      ],
      overrides: [],
    });

    expect(result.roleSlugs).toEqual(["doctor", "hr"]);
    expect(result.permissions).toEqual(new Set(["patients.view", "medical_records.create", "staff.manage"]));
  });

  it("gives no permission when the user has no role", () => {
    const result = resolveEffectivePermissions({ rolePermissions: [], overrides: [] });
    expect(result.permissions.size).toBe(0);
    expect(hasPermission(result.permissions, "patients.view")).toBe(false);
  });

  it("lets an explicit DENY beat a role grant", () => {
    const result = resolveEffectivePermissions({
      rolePermissions: [roleGrant("billing_staff", "billing.refund")],
      overrides: [{ effect: "DENY", expiresAt: null, permission: { key: "billing.refund" } }],
    });

    expect(result.permissions.has("billing.refund")).toBe(false);
    expect(result.deniedKeys).toContain("billing.refund");
  });

  it("lets an explicit DENY beat an explicit ALLOW", () => {
    const result = resolveEffectivePermissions({
      rolePermissions: [],
      overrides: [
        { effect: "ALLOW", expiresAt: null, permission: { key: "patients.update" } },
        { effect: "DENY", expiresAt: null, permission: { key: "patients.update" } },
      ],
    });

    expect(result.permissions.has("patients.update")).toBe(false);
  });

  it("adds an ALLOW that no role grants", () => {
    const result = resolveEffectivePermissions({
      rolePermissions: [],
      overrides: [
        { effect: "ALLOW", expiresAt: new Date(Date.now() + 60_000), permission: { key: "adt.discharge" } },
      ],
    });

    expect(result.permissions.has("adt.discharge")).toBe(true);
    expect(result.allowedOverrideKeys).toEqual(["adt.discharge"]);
  });

  it("ignores an expired override, allow or deny", () => {
    const past = new Date(Date.now() - 1_000);
    const result = resolveEffectivePermissions({
      rolePermissions: [roleGrant("nurse", "medical_records.view")],
      overrides: [
        { effect: "DENY", expiresAt: past, permission: { key: "medical_records.view" } },
        { effect: "ALLOW", expiresAt: past, permission: { key: "billing.refund" } },
      ],
    });

    expect(result.permissions.has("medical_records.view")).toBe(true);
    expect(result.permissions.has("billing.refund")).toBe(false);
  });
});

describe("hasPermission", () => {
  it("matches an exact key", () => {
    expect(hasPermission(new Set(["patients.view"]), "patients.view")).toBe(true);
  });

  it("matches a module wildcard", () => {
    expect(hasPermission(new Set(["patients.*"]), "patients.update")).toBe(true);
    expect(hasPermission(new Set(["patients.*"]), "billing.view")).toBe(false);
  });

  it("matches the global wildcard", () => {
    expect(hasPermission(new Set(["*"]), "system.settings.manage")).toBe(true);
  });

  it("requires every permission when asked", () => {
    const granted = new Set(["patients.view"]);
    expect(hasEveryPermission(granted, ["patients.view"])).toBe(true);
    expect(hasEveryPermission(granted, ["patients.view", "patients.delete"])).toBe(false);
  });
});
