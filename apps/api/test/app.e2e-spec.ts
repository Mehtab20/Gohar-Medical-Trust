/**
 * End-to-end checks that do not need a database:
 *  - the application boots with a full middleware stack
 *  - health endpoints answer
 *  - protected routes reject anonymous and malformed requests
 *
 * Database-backed tests live in test/rls.e2e-spec.ts and are skipped unless
 * DATABASE_URL points at a real PostgreSQL instance.
 */
process.env.NODE_ENV = "test";
process.env.DATABASE_URL ??= "postgresql://gmt:gmt@127.0.0.1:5432/gmt_not_running";
process.env.SUPABASE_URL ??= "https://example.supabase.co";
process.env.DB_STRICT_STARTUP = "false";
process.env.CORS_ORIGINS = "http://localhost:5173";

import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";

describe("Gohar Medical Trust API (bootstrap)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("reports liveness without the database", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/health/live").expect(200);
    expect(response.body.status).toBe("ok");
    expect(response.headers["x-request-id"]).toBeDefined();
  });

  it("reports readiness as unavailable when the database is down", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/health/ready");
    expect(response.status).toBe(503);
    expect(response.body.checks.database).toBe("down");
  });

  it("rejects an anonymous request to a protected route", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/departments").expect(401);
    expect(response.body.code).toBe("AUTH_REQUIRED");
    expect(response.body.message).not.toMatch(/stack|prisma/i);
  });

  it("rejects a malformed bearer token", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/departments")
      .set("authorization", "Bearer not.a.jwt")
      .expect(401);
    expect(response.body.code).toBe("AUTH_TOKEN_INVALID");
  });

  it("rejects an unsigned token", async () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ sub: "00000000-0000-0000-0000-000000000000", aud: "authenticated", exp: 9999999999 }),
    ).toString("base64url");

    const response = await request(app.getHttpServer())
      .get("/api/v1/rbac/me")
      .set("authorization", `Bearer ${header}.${payload}.`)
      .expect(401);
    expect(response.body.code).toBe("AUTH_TOKEN_INVALID");
  });

  it("validates the body of a public endpoint", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/session")
      .send({ accessToken: "short" })
      .expect(400);
    expect(response.body.statusCode).toBe(400);
  });
});
