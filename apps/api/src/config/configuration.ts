import type { Env } from "./env.validation";

/** Grouped, read-only view of the validated environment. */
export interface AppConfig {
  nodeEnv: Env["NODE_ENV"];
  isProduction: boolean;
  isTest: boolean;
  port: number;
  logLevel: Env["LOG_LEVEL"];
  corsOrigins: string[];
  database: {
    url: string;
    strictStartup: boolean;
    rlsRole: string | null;
  };
  supabase: {
    url: string;
    anonKey: string | null;
    serviceRoleKey: string | null;
    issuer: string;
    jwksUrl: string;
    audience: string;
    jwtSecret: string | null;
  };
  auth: {
    cookieName: string;
    cookieSecure: boolean;
    cookieDomain: string | null;
  };
  breakGlass: {
    minutes: number;
  };
}

export function buildConfig(env: Env): AppConfig {
  const issuer = env.SUPABASE_JWT_ISSUER ?? `${env.SUPABASE_URL.replace(/\/$/, "")}/auth/v1`;

  return {
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === "production",
    isTest: env.NODE_ENV === "test",
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    corsOrigins: env.CORS_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
    database: {
      url: env.DATABASE_URL,
      strictStartup: env.DB_STRICT_STARTUP,
      rlsRole: env.DB_RLS_ROLE ?? null,
    },
    supabase: {
      url: env.SUPABASE_URL.replace(/\/$/, ""),
      anonKey: env.SUPABASE_ANON_KEY ?? null,
      serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY ?? null,
      issuer,
      jwksUrl: `${issuer.replace(/\/$/, "")}/.well-known/jwks.json`,
      audience: env.SUPABASE_JWT_AUDIENCE,
      jwtSecret: env.SUPABASE_JWT_SECRET ?? null,
    },
    auth: {
      cookieName: env.AUTH_COOKIE_NAME,
      cookieSecure: env.AUTH_COOKIE_SECURE,
      cookieDomain: env.AUTH_COOKIE_DOMAIN ?? null,
    },
    breakGlass: {
      minutes: env.BREAK_GLASS_MINUTES,
    },
  };
}

export const APP_CONFIG = "APP_CONFIG";
