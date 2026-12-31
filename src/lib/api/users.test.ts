import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createUser,
  deactivateUser,
  hasPermission,
  listUsers,
  roleName,
  type ApiIdentity,
  type ApiRole,
} from "./users";

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("users API", () => {
  it("builds the list query from the filter values", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ items: [], total: 0, page: 2, pageSize: 10 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await listUsers({ search: "ali", page: 2, pageSize: 10 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/v1/users?search=ali&page=2&pageSize=10",
    );
  });

  it("sends the create body with role slugs", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: "user-1" }));
    vi.stubGlobal("fetch", fetchMock);

    await createUser({
      email: "ayesha@example.com",
      fullName: "Ayesha Khan",
      phone: "0300 0000000",
      roleSlugs: ["nurse"],
    });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/users");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "ayesha@example.com",
      fullName: "Ayesha Khan",
      phone: "0300 0000000",
      roleSlugs: ["nurse"],
    });
  });

  it("uses the deactivate endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: "user-1" }));
    vi.stubGlobal("fetch", fetchMock);

    await deactivateUser("user-1");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/users/user-1/deactivate");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.method).toBe("POST");
  });
});

describe("user helpers", () => {
  const identity: ApiIdentity = {
    id: "user-1",
    email: "admin@example.com",
    fullName: "Admin",
    departmentId: null,
    roles: ["admin"],
    permissions: ["users.view", "users.manage"],
    breakGlass: null,
  };

  it("checks permissions from the server identity", () => {
    expect(hasPermission(identity, "users.manage")).toBe(true);
    expect(hasPermission(identity, "users.assign_roles")).toBe(false);
    expect(hasPermission(undefined, "users.view")).toBe(false);
  });

  it("uses the API role name and a readable fallback", () => {
    const roles: ApiRole[] = [
      {
        id: "role-1",
        slug: "nurse",
        name: "Nurse",
        description: "",
        rank: 1,
        isSystem: true,
        permissionCount: 0,
        userCount: 0,
      },
    ];
    expect(roleName("nurse", roles)).toBe("Nurse");
    expect(roleName("lab_technician", roles)).toBe("lab technician");
  });
});
