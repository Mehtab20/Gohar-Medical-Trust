import { Inject, Injectable } from "@nestjs/common";
import { APP_CONFIG, type AppConfig } from "../../config/configuration";

export interface ProvisionedAuthUser {
  id: string;
  /** False when an auth account with this e-mail already existed and was linked. */
  created: boolean;
}

/** Error raised by the Supabase Auth admin API. Never carries a token. */
export class SupabaseAdminError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SupabaseAdminError";
  }
}

/**
 * Server-side Supabase Auth administration, used to provision staff accounts.
 *
 * The service role key is required and must never reach the browser. When it
 * is missing the API answers 503 instead of creating a user that cannot log in.
 */
@Injectable()
export class SupabaseAdminClient {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get configured(): boolean {
    return this.config.supabase.serviceRoleKey !== null;
  }

  private get baseUrl(): string {
    return this.config.supabase.url;
  }

  private headers(): Record<string, string> {
    const key = this.config.supabase.serviceRoleKey;
    if (!key) {
      throw new SupabaseAdminError(
        503,
        "AUTH_PROVISIONING_UNAVAILABLE",
        "SUPABASE_SERVICE_ROLE_KEY is not configured, so logins cannot be created",
      );
    }
    return {
      "content-type": "application/json",
      apikey: key,
      authorization: `Bearer ${key}`,
    };
  }

  /**
   * Creates a confirmed auth user without a password (the person sets one
   * through the reset flow), or links an existing auth account with the same
   * e-mail. The caller must delete the auth user if the database write fails.
   */
  async createUser(input: {
    email: string;
    fullName: string;
    temporaryPassword?: string;
  }): Promise<ProvisionedAuthUser> {
    const response = await fetch(`${this.baseUrl}/auth/v1/admin/users`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        email: input.email,
        email_confirm: true,
        user_metadata: { full_name: input.fullName },
        ...(input.temporaryPassword ? { password: input.temporaryPassword } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const body = (await this.parseBody(response)) as {
      id?: string;
      user?: { id?: string };
      code?: string;
      error_code?: string;
      msg?: string;
      message?: string;
    };

    if (response.ok) {
      const id = body.id ?? body.user?.id;
      if (!id) {
        throw new SupabaseAdminError(502, "AUTH_PROVISIONING_FAILED", "Supabase did not return a user id");
      }
      return { id, created: true };
    }

    const rawCode = `${body.code ?? ""} ${body.error_code ?? ""} ${body.msg ?? ""} ${body.message ?? ""}`;
    if (response.status === 409 || response.status === 422 || /exist|registered|already/i.test(rawCode)) {
      const existing = await this.findUserByEmail(input.email);
      if (existing) return { id: existing, created: false };
      throw new SupabaseAdminError(409, "AUTH_EMAIL_TAKEN", "This e-mail already has a login");
    }

    throw new SupabaseAdminError(
      response.status,
      "AUTH_PROVISIONING_FAILED",
      `Supabase rejected the new login (status ${response.status})`,
    );
  }

  /** Removes an auth user. Used to undo a failed provisioning attempt. */
  async deleteUser(authUserId: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/auth/v1/admin/users/${encodeURIComponent(authUserId)}`, {
      method: "DELETE",
      headers: this.headers(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok && response.status !== 404) {
      throw new SupabaseAdminError(
        response.status,
        "AUTH_DELETE_FAILED",
        `Supabase could not delete the login (status ${response.status})`,
      );
    }
  }

  /**
   * Ends every refresh session of one auth user. Best effort: an access token
   * that is already issued stays valid until it expires.
   */
  async signOutAll(authUserId: string): Promise<boolean> {
    try {
      const response = await fetch(
        `${this.baseUrl}/auth/v1/admin/users/${encodeURIComponent(authUserId)}/logout`,
        {
          method: "POST",
          headers: this.headers(),
          signal: AbortSignal.timeout(10_000),
        },
      );
      return response.ok || response.status === 404;
    } catch {
      return false;
    }
  }

  /** Looks up an auth user by e-mail. Returns null when none exists. */
  async findUserByEmail(email: string): Promise<string | null> {
    const wanted = email.trim().toLowerCase();
    const headers = this.headers();

    // Newer GoTrue builds support an exact e-mail filter.
    try {
      const filtered = await fetch(
        `${this.baseUrl}/auth/v1/admin/users?page=1&per_page=50&filter=${encodeURIComponent(`email.eq.${wanted}`)}`,
        { headers, signal: AbortSignal.timeout(10_000) },
      );
      if (filtered.ok) {
        const ids = await this.matchFromResponse(filtered, wanted);
        if (ids) return ids;
      }
    } catch {
      // Fall through to the paged scan.
    }

    // Older builds return every user in pages.
    for (let page = 1; page <= 3; page += 1) {
      try {
        const response = await fetch(`${this.baseUrl}/auth/v1/admin/users?page=${page}&per_page=200`, {
          headers,
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) return null;
        const ids = await this.matchFromResponse(response, wanted);
        if (ids) return ids;
        const length = await this.lastPageCount(response);
        if (length < 200) return null;
      } catch {
        return null;
      }
    }
    return null;
  }

  private async parseBody(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      return {};
    }
  }

  private async matchFromResponse(response: Response, wanted: string): Promise<string | null> {
    const body = (await this.parseBody(response)) as { users?: Array<{ id?: string; email?: string }> };
    if (!Array.isArray(body.users)) return null;
    const match = body.users.find((user) => user.email?.toLowerCase() === wanted && user.id);
    return match?.id ?? null;
  }

  private async lastPageCount(response: Response): Promise<number> {
    const body = (await response
      .clone()
      .json()
      .catch(() => ({}))) as {
      users?: unknown[];
      aud?: string;
    };
    return Array.isArray(body.users) ? body.users.length : 0;
  }
}
