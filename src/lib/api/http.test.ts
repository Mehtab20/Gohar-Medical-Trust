import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, getApiErrorMessage } from "./http";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("sends JSON with the session cookie and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiRequest<{ ok: boolean }>("/users", {
      method: "POST",
      body: JSON.stringify({ fullName: "Ayesha Khan" }),
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/users");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.credentials).toBe("include");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  });

  it("maps the API error contract to ApiError", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          statusCode: 409,
          code: "LAST_SUPER_ADMIN",
          message: "At least one active super administrator must remain.",
          requestId: "req-1",
        },
        409,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/users/1")).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      code: "LAST_SUPER_ADMIN",
      requestId: "req-1",
    });
  });

  it("returns undefined for 204 responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/users/1/deactivate", { method: "POST" })).resolves.toBeUndefined();
  });

  it("refreshes the session once after a 401 and retries the call", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: "AUTH_REQUIRED" }, 401))
      .mockResolvedValueOnce(jsonResponse({ refreshed: true }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest<{ ok: boolean }>("/users")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe("/api/v1/auth/refresh");
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).method).toBe("POST");
  });

  it("keeps the 401 when the refresh also fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: "AUTH_REQUIRED", message: "Sign in first" }, 401))
      .mockResolvedValueOnce(jsonResponse({ code: "INVALID_TOKEN" }, 401));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/users")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never refreshes inside an auth call", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ code: "AUTH_REQUIRED" }, 401));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/auth/session", { method: "DELETE" })).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses a safe message when the server cannot be reached", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/users")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });
});

describe("getApiErrorMessage", () => {
  it("explains an expired session", () => {
    const error = new ApiError({ message: "Authentication is required", status: 401, code: "AUTH_REQUIRED" });
    expect(getApiErrorMessage(error, "fallback")).toContain("session has expired");
  });

  it("keeps the server permission message", () => {
    const error = new ApiError({
      message: "Missing permission: users.manage",
      status: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });
    expect(getApiErrorMessage(error, "fallback")).toBe("Missing permission: users.manage");
  });
});
