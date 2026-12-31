import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "./audit.service";

/**
 * Emergency clinical access. Rules:
 *  - the caller needs `break_glass.request`
 *  - a written justification is mandatory
 *  - the grant expires (configured window, maximum 8 hours)
 *  - creation is audited immediately, with a notification hook for the admins
 *  - a reviewer must close the grant afterwards
 */
@Injectable()
export class BreakGlassService {
  private readonly logger = new Logger(BreakGlassService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async createGrant(input: {
    user: AuthenticatedUser;
    permissionKey: string;
    reason: string;
    minutes: number;
  }): Promise<{ id: string; expiresAt: Date }> {
    const reason = input.reason.trim();
    if (reason.length < 10) {
      throw AppException.unprocessable(
        "BREAK_GLASS_REASON_REQUIRED",
        "Give a justification of at least 10 characters for emergency access",
      );
    }

    const minutes = Math.min(Math.max(input.minutes, 5), 480);
    const expiresAt = new Date(Date.now() + minutes * 60_000);

    const grant = await this.prisma.$transaction(async (tx) => {
      const created = await tx.breakGlassGrant.create({
        data: {
          userId: input.user.id,
          permissionKey: input.permissionKey,
          reason,
          expiresAt,
        },
        select: { id: true, expiresAt: true },
      });

      await this.audit.record(
        {
          actor: input.user,
          action: "break_glass.grant",
          resourceType: "break_glass_grants",
          resourceId: created.id,
          isBreakGlass: true,
          justification: reason,
          metadata: { permissionKey: input.permissionKey, expiresAt: expiresAt.toISOString() },
        },
        tx,
      );

      return created;
    });

    // Notification hook: replace with the hospital's mail or pager integration.
    this.logger.warn(
      `Break-glass granted to ${input.user.email} for ${input.permissionKey}, expires ${expiresAt.toISOString()}. Administrators must review.`,
    );

    return grant;
  }

  async review(reviewer: AuthenticatedUser, grantId: string): Promise<void> {
    const grant = await this.prisma.breakGlassGrant.findUnique({
      where: { id: grantId },
      select: { id: true, reviewedAt: true, userId: true },
    });
    if (!grant) throw AppException.notFound("Break-glass grant");
    if (grant.reviewedAt) {
      throw AppException.conflict("ALREADY_REVIEWED", "This grant is already reviewed");
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.breakGlassGrant.update({
        where: { id: grantId },
        data: { reviewedAt: new Date(), approvedById: reviewer.id },
      });
      await this.audit.record(
        {
          actor: reviewer,
          action: "break_glass.review",
          resourceType: "break_glass_grants",
          resourceId: grantId,
          metadata: { subjectUserId: grant.userId },
        },
        tx,
      );
    });
  }
}
