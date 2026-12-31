import type { ExecutionContext } from "@nestjs/common";
import type { AppConfig } from "../../config/configuration";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { BREAK_GLASS_KEY } from "../../common/decorators/break-glass.decorator";
import { PERMISSIONS_KEY } from "../../common/decorators/require-permissions.decorator";
import { PermissionsGuard } from "./permissions.guard";

interface FakeRequest {
  user?: AuthenticatedUser;
  header: (name: string) => string | undefined;
}

function buildContext(request: FakeRequest): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}), getNext: () => undefined }),
  } as unknown as ExecutionContext;
}

function buildUser(permissions: string[]): AuthenticatedUser {
  return {
    id: "u1",
    authUserId: "a1",
    email: "staff@example.com",
    fullName: "Staff Member",
    departmentId: null,
    roleSlugs: ["doctor"],
    permissions: new Set(permissions),
    breakGlass: null,
  };
}

function buildGuard(metadata: Record<string, unknown>, grants = true) {
  const reflector = {
    getAllAndOverride: (key: string) => metadata[key],
  };
  const breakGlass = {
    createGrant: jest.fn().mockResolvedValue({ id: "g1", expiresAt: new Date(Date.now() + 60_000) }),
  } as never;
  const config = { breakGlass: { minutes: 60 }, isProduction: false } as unknown as AppConfig;

  return {
    guard: new PermissionsGuard(reflector as never, breakGlass, config),
    breakGlass,
    grants,
  };
}

describe("PermissionsGuard", () => {
  it("allows a route that requires no permission", async () => {
    const { guard } = buildGuard({});
    await expect(guard.canActivate(buildContext({ header: () => undefined }))).resolves.toBe(true);
  });

  it("allows a caller who holds the permission", async () => {
    const { guard } = buildGuard({ [PERMISSIONS_KEY]: ["departments.view"] });
    const context = buildContext({ user: buildUser(["departments.view"]), header: () => undefined });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it("denies a caller without the permission", async () => {
    const { guard } = buildGuard({ [PERMISSIONS_KEY]: ["departments.manage"] });
    const context = buildContext({ user: buildUser(["departments.view"]), header: () => undefined });
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: { code: "INSUFFICIENT_PERMISSIONS" },
    });
  });

  it("denies every listed permission when one is missing", async () => {
    const { guard } = buildGuard({ [PERMISSIONS_KEY]: ["departments.view", "departments.manage"] });
    const context = buildContext({ user: buildUser(["departments.view"]), header: () => undefined });
    await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 403 });
  });

  it("rejects an anonymous request on a protected route", async () => {
    const { guard } = buildGuard({ [PERMISSIONS_KEY]: ["patients.view"] });
    await expect(guard.canActivate(buildContext({ header: () => undefined }))).rejects.toMatchObject({
      response: { code: "AUTH_REQUIRED" },
    });
  });

  it("does not grant break-glass access on a route that is not eligible", async () => {
    const { guard, breakGlass } = buildGuard({ [PERMISSIONS_KEY]: ["billing.refund"] });
    const context = buildContext({
      user: buildUser([]),
      header: (name) => (name === "x-break-glass-reason" ? "Emergency refund during a power cut" : undefined),
    });
    await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 403 });
    expect((breakGlass as unknown as { createGrant: jest.Mock }).createGrant).not.toHaveBeenCalled();
  });

  it("creates an audited grant on an eligible route with a reason", async () => {
    const { guard, breakGlass } = buildGuard({
      [PERMISSIONS_KEY]: ["medical_records.view"],
      [BREAK_GLASS_KEY]: "medical_records.view",
    });
    const user = buildUser([]);
    const context = buildContext({
      user,
      header: (name) =>
        name === "x-break-glass-reason" ? "Unconscious patient in the emergency room" : undefined,
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect((breakGlass as unknown as { createGrant: jest.Mock }).createGrant).toHaveBeenCalledTimes(1);
    expect(user.breakGlass?.reason).toContain("Unconscious patient");
  });

  it("does not use break-glass without a reason", async () => {
    const { guard } = buildGuard({
      [PERMISSIONS_KEY]: ["medical_records.view"],
      [BREAK_GLASS_KEY]: "medical_records.view",
    });
    const context = buildContext({ user: buildUser([]), header: () => undefined });
    await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 403 });
  });
});
