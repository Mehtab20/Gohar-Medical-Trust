import type { AppConfig } from "../../config/configuration";
import { SupabaseAdminClient, SupabaseAdminError } from "./supabase-admin.client";

type MockResponse = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  clone: () => MockResponse;
};

function config(serviceRoleKey: string | null): AppConfig {
  return { supabase: { url: "https://example.supabase.co", serviceRoleKey } } as unknown as AppConfig;
}

function response(status: number, body: unknown): MockResponse {
  const mock: MockResponse = {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    clone: () => mock,
  };
  return mock;
}

describe("SupabaseAdminClient", () => {
  const fetchMock = jest.fn<Promise<MockResponse>, [string, RequestInit?]>();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("creates a confirmed login with the service role key", async () => {
    fetchMock.mockResolvedValueOnce(response(200, { id: "auth-1" }));
    const client = new SupabaseAdminClient(config("service-key"));

    const result = await client.createUser({ email: "doctor@example.com", fullName: "Dr A" });

    expect(result).toEqual({ id: "auth-1", created: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://example.supabase.co/auth/v1/admin/users");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer service-key");
    expect(headers.apikey).toBe("service-key");
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "doctor@example.com",
      email_confirm: true,
      user_metadata: { full_name: "Dr A" },
    });
  });

  it("links an existing login instead of failing", async () => {
    fetchMock
      .mockResolvedValueOnce(response(422, { error_code: "email_exists", msg: "Email already exists" }))
      .mockResolvedValueOnce(response(200, { users: [{ id: "auth-2", email: "nurse@example.com" }] }));
    const client = new SupabaseAdminClient(config("service-key"));

    const result = await client.createUser({ email: "nurse@example.com", fullName: "Nurse B" });

    expect(result).toEqual({ id: "auth-2", created: false });
  });

  it("reports a taken e-mail when no login can be found", async () => {
    fetchMock
      .mockResolvedValueOnce(response(422, { error_code: "email_exists" }))
      .mockResolvedValueOnce(response(200, { users: [] }))
      .mockResolvedValueOnce(response(200, { users: [] }));
    const client = new SupabaseAdminClient(config("service-key"));

    await expect(
      client.createUser({ email: "taken@example.com", fullName: "Someone" }),
    ).rejects.toMatchObject({ code: "AUTH_EMAIL_TAKEN" });
  });

  it("refuses to provision without the service role key", async () => {
    const client = new SupabaseAdminClient(config(null));

    expect(client.configured).toBe(false);
    await expect(client.createUser({ email: "x@example.com", fullName: "X Y" })).rejects.toBeInstanceOf(
      SupabaseAdminError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats a failed session sign-out as a soft failure", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network"));
    const client = new SupabaseAdminClient(config("service-key"));

    await expect(client.signOutAll("auth-1")).resolves.toBe(false);
  });
});
