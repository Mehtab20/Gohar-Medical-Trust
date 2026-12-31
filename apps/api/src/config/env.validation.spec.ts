import { validateEnv } from "./env.validation";

const base = {
  DATABASE_URL: "postgresql://gmt:gmt@localhost:5432/gmt",
  SUPABASE_URL: "https://example.supabase.co",
};

describe("validateEnv", () => {
  it("applies development defaults", () => {
    const env = validateEnv(base);
    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(8080);
    expect(env.SUPABASE_JWT_AUDIENCE).toBe("authenticated");
    expect(env.AUTH_COOKIE_SECURE).toBe(false);
  });

  it("rejects a missing database url", () => {
    expect(() => validateEnv({ SUPABASE_URL: base.SUPABASE_URL })).toThrow(/DATABASE_URL/);
  });

  it("rejects a non-postgres database url", () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: "mysql://x/y" })).toThrow(/postgres/);
  });

  it("rejects an invalid supabase url", () => {
    expect(() => validateEnv({ ...base, SUPABASE_URL: "not-a-url" })).toThrow(/SUPABASE_URL/);
  });

  it("accepts a full production configuration", () => {
    const env = validateEnv({
      ...base,
      NODE_ENV: "production",
      AUTH_COOKIE_SECURE: "true",
      DB_RLS_ROLE: "gmt_app",
      SUPABASE_JWT_ISSUER: "https://example.supabase.co/auth/v1",
    });
    expect(env.NODE_ENV).toBe("production");
    expect(env.DB_RLS_ROLE).toBe("gmt_app");
  });

  it("refuses insecure production settings", () => {
    expect(() => validateEnv({ ...base, NODE_ENV: "production" })).toThrow(/Insecure production/);
  });

  it("refuses an unsafe RLS role name", () => {
    expect(() => validateEnv({ ...base, DB_RLS_ROLE: "gmt_app; DROP ROLE x" })).toThrow(/DB_RLS_ROLE/);
  });
});
