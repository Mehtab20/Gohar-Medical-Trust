import { randomUUID } from "node:crypto";
import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { NotificationCategory } from "@prisma/client";
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppException } from "../../common/errors/app.exception";
import { clean } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

export class ListNotificationsQuery {
  @IsOptional() @IsString() unread?: string;
}

export class SendNotificationDto {
  @IsUUID() userId!: string;
  @IsString() @MinLength(2) @MaxLength(160) title!: string;
  @IsString() @MinLength(2) @MaxLength(2000) body!: string;
  @IsOptional() @IsEnum(NotificationCategory) category?: NotificationCategory;
  @IsOptional() @IsString() @MaxLength(300) link?: string;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** RLS limits rows to the signed-in user's own notifications. */
  async list(actor: AuthenticatedUser, q: ListNotificationsQuery) {
    const unreadOnly = q.unread === "true" || q.unread === "1";
    return this.prisma.withRlsContext(actor.id, (tx) =>
      tx.notification.findMany({
        where: { userId: actor.id, ...(unreadOnly ? { isRead: false } : {}) },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    );
  }

  async unreadCount(actor: AuthenticatedUser) {
    const count = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.notification.count({ where: { userId: actor.id, isRead: false } }),
    );
    return { count };
  }

  async markRead(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const result = await tx.notification.updateMany({
        where: { id, userId: actor.id },
        data: { isRead: true, readAt: new Date() },
      });
      if (result.count === 0) throw AppException.notFound("Notification");
      return { id, isRead: true };
    });
  }

  async markAllRead(actor: AuthenticatedUser) {
    const result = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.notification.updateMany({
        where: { userId: actor.id, isRead: false },
        data: { isRead: true, readAt: new Date() },
      }),
    );
    return { updated: result.count };
  }

  /**
   * Sends a notification to another user. The INSERT uses raw SQL without
   * RETURNING, because the sender cannot SELECT the recipient's row.
   */
  async send(actor: AuthenticatedUser, dto: SendNotificationDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const target = await tx.user.findFirst({
        where: { id: dto.userId, isActive: true, deletedAt: null },
        select: { id: true },
      });
      if (!target) throw AppException.unprocessable("USER_NOT_FOUND", "The recipient was not found or is not active");
      const id = randomUUID();
      const category = dto.category ?? NotificationCategory.GENERAL;
      const link = clean(dto.link);
      await tx.$executeRaw`
        INSERT INTO notifications (id, user_id, title, body, category, link)
        VALUES (${id}::uuid, ${dto.userId}::uuid, ${dto.title.trim()}, ${dto.body.trim()}, ${category}::notification_category, ${link})
      `;
      const created = {
        id,
        userId: dto.userId,
        title: dto.title.trim(),
        body: dto.body.trim(),
        category,
        link,
        isRead: false,
        readAt: null,
      };
      await this.audit.record(
        { actor, action: "notifications.send", resourceType: "notifications", resourceId: id, after: created },
        tx,
      );
      return created;
    });
  }
}

@ApiTags("notifications")
@ApiBearerAuth()
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: "List my notifications" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListNotificationsQuery) {
    return this.service.list(user, query);
  }

  @Get("unread-count")
  @ApiOperation({ summary: "Count my unread notifications" })
  unreadCount(@CurrentUser() user: AuthenticatedUser) {
    return this.service.unreadCount(user);
  }

  @Patch("read-all")
  @ApiOperation({ summary: "Mark all my notifications as read" })
  markAllRead(@CurrentUser() user: AuthenticatedUser) {
    return this.service.markAllRead(user);
  }

  @Patch(":id/read")
  @ApiOperation({ summary: "Mark one of my notifications as read" })
  markRead(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.markRead(user, id);
  }

  @Post()
  @RequirePermissions("notifications.send")
  @ApiOperation({ summary: "Send a notification to a user" })
  send(@CurrentUser() user: AuthenticatedUser, @Body() dto: SendNotificationDto) {
    return this.service.send(user, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
