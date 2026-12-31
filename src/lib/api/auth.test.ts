import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { ApiError } from "./http";
import { isSignInConfigured, signIn, signOut } from "./auth";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("sign-in configuration", () => {
  it("reports missing settings when the Supabase env values are empty", () => {
    expect(isSignInConfigured()).toBe(false);
  });
});

describe("signIn", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stops before any request when sign-in is not configured", async () => {
    await expect(signIn("doctor@example.com", "secret")).rejects.toMatchObject({
      code: "AUTH_NOT_CONFIGURED",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("signOut", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends DELETE to the session endpoint without a token in the body", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await signOut();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/auth/session");
    expect((init as RequestInit).method).toBe("DELETE");
    expect((init as RequestInit).body).toBeUndefined();
  });

  it("turns a failed request into an ApiError", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ code: "AUTH_REQUIRED", message: "Sign in first" }, 401),
    );
    await expect(signOut()).rejects.toBeInstanceOf(ApiError);
  });
});
