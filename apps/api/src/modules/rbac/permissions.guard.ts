import { Inject, Injectable, Logger, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { APP_CONFIG, type AppConfig } from "../../config/configuration";
import { BREAK_GLASS_KEY } from "../../common/decorators/break-glass.decorator";
import { PERMISSIONS_KEY } from "../../common/decorators/require-permissions.decorator";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { BreakGlassService } from "../audit/break-glass.service";
import { hasPermission } from "./permission-resolution";

/**
 * Layer 2/3: authorization. Deny by default: a route without
 * `@RequirePermissions` still needs a session, and permissions come from the
 * database for every request.
 *
 * Emergency access: a route marked with `@BreakGlassEligible(permission)` can
 * be reached by a clinical user who sends `x-break-glass-reason`. The grant is
 * time limited, audited immediately, and flagged for review.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly breakGlass: BreakGlassService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if (required.length === 0) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user) throw AppException.unauthenticated();

    const missing = required.filter((key) => !hasPermission(user.permissions, key));
    if (missing.length === 0) return true;

    const eligibleFor = this.reflector.getAllAndOverride<string | undefined>(BREAK_GLASS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const reason = request.header("x-break-glass-reason")?.trim();
    const canBreakGlass =
      eligibleFor !== undefined && missing.length === 1 && missing[0] === eligibleFor && Boolean(reason);

    if (canBreakGlass && reason) {
      const grant = await this.breakGlass.createGrant({
        user,
        permissionKey: eligibleFor,
        reason,
        minutes: this.config.breakGlass.minutes,
      });
      user.breakGlass = { reason, expiresAt: grant.expiresAt };
      // The new grant is time limited; it does not widen the current session's
      // permission set beyond this endpoint.
      this.logger.warn(
        `Break-glass access used by ${user.email} for ${eligibleFor} until ${grant.expiresAt.toISOString()}`,
      );
      return true;
    }

    throw AppException.forbidden(`Missing permission: ${missing.join(", ")}`, "INSUFFICIENT_PERMISSIONS");
  }
}
