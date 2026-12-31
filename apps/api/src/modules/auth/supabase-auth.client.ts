import { Inject, Injectable } from "@nestjs/common";
import { APP_CONFIG, type AppConfig } from "../../config/configuration";

export interface SupabaseSessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: string;
}

/**
 * Minimal Supabase Auth client for the server side session endpoints.
 * Only three calls are needed: refresh, sign-out and (admin) user disable.
 * Errors are surfaced as generic auth errors; upstream bodies are not logged.
 */
@Injectable()
export class SupabaseAuthClient {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private get anonKey(): string {
    if (!this.config.supabase.anonKey) {
      throw new Error("SUPABASE_ANON_KEY is not configured");
    }
    return this.config.supabase.anonKey;
  }

  /** Exchanges a refresh token. Supabase rotates the token on every call. */
  async refresh(refreshToken: string): Promise<SupabaseSessionTokens> {
    const response = await fetch(`${this.config.supabase.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: this.anonKey,
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`Supabase refresh failed with status ${response.status}`);
    }

    const body = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      token_type?: string;
    };

    if (!body.access_token || !body.refresh_token) {
      throw new Error("Supabase refresh returned an incomplete session");
    }

    return {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      expiresIn: body.expires_in ?? 3600,
      tokenType: body.token_type ?? "bearer",
    };
  }

  /** Revokes a refresh token at Supabase. Safe to call on logout. */
  async revoke(refreshToken: string): Promise<void> {
    const response = await fetch(`${this.config.supabase.url}/auth/v1/logout`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: this.anonKey,
        authorization: `Bearer ${refreshToken}`,
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok && response.status !== 401 && response.status !== 403) {
      throw new Error(`Supabase logout failed with status ${response.status}`);
    }
  }
}
