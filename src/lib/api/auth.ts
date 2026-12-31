import { ApiError, apiRequest } from "./http";

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? "";
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

/** Supabase Auth base URL, without a trailing slash. */
export const SUPABASE_URL = rawSupabaseUrl.replace(/\/+$/, "");

/**
 * Sign-in needs the Supabase project URL and the anon key. Without them the
 * page shows a clear message instead of sending a request that must fail.
 */
export function isSignInConfigured(): boolean {
  return SUPABASE_URL.length > 0 && supabaseAnonKey.length > 0;
}

export interface SessionUser {
  userId: string;
  email: string;
}

interface SupabaseTokenBody {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  error?: unknown;
  error_description?: unknown;
  error_code?: unknown;
  msg?: unknown;
  message?: unknown;
}

function supabaseMessage(body: SupabaseTokenBody, status: number): string {
  const raw =
    body.error_description ?? body.msg ?? body.message ?? (typeof body.error === "string" ? body.error : "");
  const text = typeof raw === "string" ? raw : "";

  if (status === 400 && /invalid login credentials/i.test(text)) {
    return "The email or the password is not correct.";
  }
  if (status === 400 && /email not confirmed/i.test(text)) {
    return "This email is not confirmed yet. Ask an administrator for help.";
  }
  if (status === 429) {
    return "Too many sign-in attempts. Wait a minute and try again.";
  }
  if (status >= 500) {
    return "The sign-in service is not available. Try again in a moment.";
  }
  return text.length > 0 ? text : `Sign-in failed (${status}).`;
}

/**
 * Supabase Auth checks the password and returns a token pair. The pair goes
 * straight to the API, which stores it in HTTP-only cookies. Browser code
 * never keeps a token in storage.
 */
async function requestTokens(email: string, password: string): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}> {
  if (!isSignInConfigured()) {
    throw new ApiError({
      message:
        "Sign-in is not configured for this site. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then build the site again.",
      status: 0,
      code: "AUTH_NOT_CONFIGURED",
    });
  }

  let response: Response;
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new ApiError({
      message: "The server could not be reached. Check your connection and try again.",
      status: 0,
      code: "NETWORK_ERROR",
    });
  }

  const text = await response.text();
  let body: SupabaseTokenBody = {};
  if (text.length > 0) {
    try {
      body = JSON.parse(text) as SupabaseTokenBody;
    } catch {
      throw new ApiError({
        message: "The sign-in service returned an invalid response.",
        status: response.status,
        code: "INVALID_RESPONSE",
      });
    }
  }

  if (!response.ok) {
    throw new ApiError({
      message: supabaseMessage(body, response.status),
      status: response.status,
      code: "SIGN_IN_FAILED",
    });
  }

  const accessToken = typeof body.access_token === "string" ? body.access_token : "";
  const refreshToken = typeof body.refresh_token === "string" ? body.refresh_token : "";
  if (accessToken.length === 0 || refreshToken.length === 0) {
    throw new ApiError({
      message: "The sign-in service did not return a session. Try again.",
      status: response.status,
      code: "INVALID_SESSION",
    });
  }

  return {
    accessToken,
    refreshToken,
    expiresIn: typeof body.expires_in === "number" ? body.expires_in : 3600,
  };
}

/**
 * Full sign-in: Supabase checks the password, then the API turns the tokens
 * into a session cookie. The API also confirms that an active hospital
 * account is linked to the login.
 */
export async function signIn(email: string, password: string): Promise<SessionUser> {
  const tokens = await requestTokens(email.trim(), password);

  return apiRequest<SessionUser>("/auth/session", {
    method: "POST",
    body: JSON.stringify({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
    }),
  });
}

/** Asks the API to rotate the cookies with the refresh cookie. */
export async function refreshSession(): Promise<void> {
  await apiRequest<{ refreshed: boolean }>("/auth/refresh", { method: "POST" });
}

/** Clears the API session and revokes the refresh token. */
export async function signOut(): Promise<void> {
  await apiRequest<void>("/auth/session", { method: "DELETE" });
}
