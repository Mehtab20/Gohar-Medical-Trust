import { Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { Type } from "class-transformer";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "./audit.service";
import { BreakGlassService } from "./break-glass.service";

class ListAuditLogsQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @IsString()
  cursor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  resourceType?: string;
}

@ApiTags("audit")
@ApiBearerAuth()
@Controller("audit-logs")
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermissions("audit_logs.view")
  @ApiOperation({ summary: "Read the audit trail (append-only, newest first)" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListAuditLogsQuery) {
    return this.audit.list(user, {
      limit: query.limit ?? 50,
      cursor: query.cursor,
      resourceType: query.resourceType,
    });
  }

  @Get("stats")
  @RequirePermissions("audit_logs.view")
  @ApiOperation({ summary: "Counters for the audit log screen" })
  stats(@CurrentUser() user: AuthenticatedUser) {
    return this.audit.stats(user);
  }
}

@ApiTags("break-glass")
@ApiBearerAuth()
@Controller("break-glass")
export class BreakGlassController {
  constructor(private readonly breakGlass: BreakGlassService) {}

  @Post(":grantId/review")
  @RequirePermissions("break_glass.review")
  @ApiOperation({ summary: "Close an emergency access grant after review" })
  async review(@CurrentUser() user: AuthenticatedUser, @Param("grantId") grantId: string) {
    await this.breakGlass.review(user, grantId);
    return { id: grantId, reviewed: true };
  }
}
