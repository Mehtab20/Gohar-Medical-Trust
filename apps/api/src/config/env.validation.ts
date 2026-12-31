import { z } from "zod";

/**
 * Environment contract. The API refuses to start when a value is missing or
 * malformed, so a misconfigured deployment fails loudly instead of silently
 * running with an insecure default.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),

  DATABASE_URL: z
    .string()
    .min(1)
    .refine((value) => value.startsWith("postgres://") || value.startsWith("postgresql://"), {
      message: "DATABASE_URL must be a postgres:// or postgresql:// connection string",
    }),
  DB_STRICT_STARTUP: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** Optional role switch that makes RLS apply to the API connection. */
  DB_RLS_ROLE: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/, "DB_RLS_ROLE must be a plain lowercase identifier")
    .optional(),

  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_JWT_ISSUER: z.string().url().optional(),
  SUPABASE_JWT_AUDIENCE: z.string().min(1).default("authenticated"),
  SUPABASE_JWT_SECRET: z.string().min(32).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),

  AUTH_COOKIE_NAME: z.string().min(1).default("gmt_session"),
  AUTH_COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  AUTH_COOKIE_DOMAIN: z.string().min(1).optional(),

  BREAK_GLASS_MINUTES: z.coerce.number().int().min(5).max(480).default(60),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  if (result.data.NODE_ENV === "production") {
    const problems: string[] = [];
    if (!result.data.AUTH_COOKIE_SECURE) problems.push("AUTH_COOKIE_SECURE must be true");
    if (!result.data.DB_RLS_ROLE) problems.push("DB_RLS_ROLE must be set so RLS applies to API queries");
    if (!result.data.SUPABASE_JWT_ISSUER) problems.push("SUPABASE_JWT_ISSUER must be set");
    if (problems.length > 0) {
      throw new Error(`Insecure production configuration:\n  - ${problems.join("\n  - ")}`);
    }
  }

  return result.data;
}
