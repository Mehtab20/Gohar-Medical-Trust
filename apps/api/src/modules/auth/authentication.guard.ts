import { Inject, Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { APP_CONFIG, type AppConfig } from "../../config/configuration";
import { IS_PUBLIC_KEY } from "../../common/decorators/public.decorator";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { RbacService } from "../rbac/rbac.service";
import { TokenVerifier } from "./token-verifier.service";

export type RequestWithUser = Request & { user?: AuthenticatedUser };

/**
 * Layer 1: authentication. Verifies the Supabase JWT (cookie or bearer), then
 * maps the auth identity to an active internal user and loads permissions.
 * The request is rejected when either step fails.
 */
@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokenVerifier: TokenVerifier,
    private readonly rbac: RbacService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractToken(request);
    if (!token) throw AppException.unauthenticated();

    const verified = await this.tokenVerifier.verify(token);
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

    const effective = await this.rbac.resolvePermissions(identity.id);
    request.user = {
      id: identity.id,
      authUserId: identity.authUserId,
      email: identity.email,
      fullName: identity.fullName,
      departmentId: identity.departmentId,
      roleSlugs: effective.roleSlugs,
      permissions: effective.permissions,
      breakGlass: null,
    };
    return true;
  }

  private extractToken(request: Request): string | null {
    const header = request.header("authorization");
    if (header?.toLowerCase().startsWith("bearer ")) {
      const token = header.slice(7).trim();
      if (token) return token;
    }

    const cookieName = this.config.auth.cookieName;
    const cookies = parseCookies(request.header("cookie"));
    return cookies[cookieName] ?? null;
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      result[name] = decodeURIComponent(value);
    } catch {
      result[name] = value;
    }
  }
  return result;
}
