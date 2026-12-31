import { Reflector } from "@nestjs/core";
import { PERMISSIONS_KEY } from "../../common/decorators/require-permissions.decorator";
import { PermissionsGuard } from "../rbac/permissions.guard";
import { PERMISSIONS, ROLES } from "../rbac/permissions.catalog";
import { hasPermission } from "../rbac/permission-resolution";

const CLINICAL_KEYS = [
  "patients.view",
  "patients.create",
  "medical_records.view",
  "appointments.view",
  "adt.view",
  "laboratory.view",
  "radiology.view",
  "pharmacy.view",
  "billing.view",
  "inventory.view",
  "staff.view",
  "hr.view",
  "reports.view",
  "users.view",
  "audit_logs.view",
];

describe("Marketing role isolation", () => {
  const marketing = ROLES.find((role) => role.slug === "marketing");

  it("exists in the catalog with only marketing permissions", () => {
    expect(marketing).toBeDefined();
    expect(Array.isArray(marketing!.permissions)).toBe(true);
    const permissions = marketing!.permissions as string[];
    expect(permissions.length).toBeGreaterThan(0);
    expect(permissions.every((key) => key.startsWith("marketing."))).toBe(true);
  });

  it("has permission keys that exist in the catalog", () => {
    const known = new Set(PERMISSIONS.map((p) => p.key));
    for (const key of marketing!.permissions as string[]) expect(known.has(key)).toBe(true);
  });

  it("has no clinical permission", () => {
    const granted = new Set(marketing!.permissions as string[]);
    for (const key of CLINICAL_KEYS) expect(hasPermission(granted, key)).toBe(false);
  });

  it("is refused by PermissionsGuard on a clinical endpoint", async () => {
    const reflector = {
      getAllAndOverride: (key: string) =>
        key === PERMISSIONS_KEY ? ["medical_records.view"] : undefined,
    } as unknown as Reflector;
    const breakGlass = { createGrant: jest.fn() } as never;
    const config = { breakGlass: { minutes: 15 } } as never;
    const guard = new PermissionsGuard(reflector, breakGlass, config);
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: "u1", email: "m@example.com", permissions: new Set(marketing!.permissions as string[]) },
          header: () => undefined,
        }),
      }),
    } as never;

    await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 403 });
  });
});
