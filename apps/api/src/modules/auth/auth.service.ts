import { Inject, Injectable } from "@nestjs/common";
import type { Response } from "express";
import { APP_CONFIG, type AppConfig } from "../../config/configuration";
import { AppException } from "../../common/errors/app.exception";
import { AuditService } from "../audit/audit.service";
import { RbacService } from "../rbac/rbac.service";
import { SupabaseAuthClient } from "./supabase-auth.client";
import { TokenVerifier } from "./token-verifier.service";

const REFRESH_COOKIE_SUFFIX = "_refresh";

/**
 * Session endpoints. Supabase Auth issues the tokens; the API stores them in
 * HTTP-only cookies so browser code never keeps a token in localStorage.
 * The refresh token rotates on every refresh call.
 */
@Injectable()
export class AuthService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly verifier: TokenVerifier,
    private readonly supabase: SupabaseAuthClient,
    private readonly rbac: RbacService,
    private readonly audit: AuditService,
  ) {}

  private get refreshCookieName(): string {
    return `${this.config.auth.cookieName}${REFRESH_COOKIE_SUFFIX}`;
  }

  /** Stores a Supabase session in cookies after verifying it and mapping the user. */
  async establishSession(
    tokens: { accessToken: string; refreshToken: string; expiresIn: number },
    response: Response,
  ) {
    const verified = await this.verifier.verify(tokens.accessToken);
    const identity = await this.rbac.loadIdentity(verified.subject);
    if (!identity) {
      throw AppException.forbidden(
        "No active hospital account is linked to this login",
        "ACCOUNT_NOT_PROVISIONED",
      );
    }
    if (!identity.isActive) {
      throw AppException.forbidden("This account is deactivated", "ACCOUNT_INACTIVE");
    }

    this.setCookies(response, tokens);
    await this.audit.record({
      actor: { id: identity.id, email: identity.email, roleSlugs: [] },
      action: "auth.session.created",
      resourceType: "users",
      resourceId: identity.id,
    });

    return { userId: identity.id, email: identity.email };
  }

  async refresh(refreshToken: string, response: Response): Promise<void> {
    let tokens;
    try {
      tokens = await this.supabase.refresh(refreshToken);
    } catch {
      this.clearCookies(response);
      throw AppException.invalidToken("The session has ended. Sign in again.");
    }
    // Verify before trusting the new tokens.
    await this.verifier.verify(tokens.accessToken);
    this.setCookies(response, tokens);
  }

  async logout(refreshToken: string | null, response: Response): Promise<void> {
    if (refreshToken) {
      try {
        await this.supabase.revoke(refreshToken);
      } catch {
        // Revocation is best effort; the cookies are cleared regardless.
      }
    }
    this.clearCookies(response);
  }

  private setCookies(
    response: Response,
    tokens: { accessToken: string; refreshToken: string; expiresIn: number },
  ): void {
    const base = {
      httpOnly: true,
      secure: this.config.auth.cookieSecure,
      sameSite: "lax" as const,
      path: "/",
      ...(this.config.auth.cookieDomain ? { domain: this.config.auth.cookieDomain } : {}),
    };
    response.cookie(this.config.auth.cookieName, tokens.accessToken, {
      ...base,
      maxAge: tokens.expiresIn * 1000,
    });
    response.cookie(this.refreshCookieName, tokens.refreshToken, {
      ...base,
      maxAge: 30 * 24 * 3600 * 1000,
    });
  }

  private clearCookies(response: Response): void {
    const base = {
      httpOnly: true,
      secure: this.config.auth.cookieSecure,
      sameSite: "lax" as const,
      path: "/",
      ...(this.config.auth.cookieDomain ? { domain: this.config.auth.cookieDomain } : {}),
    };
    response.clearCookie(this.config.auth.cookieName, base);
    response.clearCookie(this.refreshCookieName, base);
  }
}
