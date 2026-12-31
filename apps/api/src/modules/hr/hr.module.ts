import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { LeaveStatus, Prisma, ShiftType } from "@prisma/client";
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppException } from "../../common/errors/app.exception";
import { clean, parseDateOnly, timeToMinutes } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ListSchedulesQuery {
  @IsOptional() @IsString() @Matches(DATE_PATTERN) from?: string;
  @IsOptional() @IsString() @Matches(DATE_PATTERN) to?: string;
  @IsOptional() @IsUUID() staffId?: string;
}

export class CreateScheduleDto {
  @IsUUID() staffId!: string;
  @IsString() @Matches(DATE_PATTERN) shiftDate!: string;
  @IsEnum(ShiftType) shift!: ShiftType;
  @IsString() @Matches(TIME_PATTERN) startTime!: string;
  @IsString() @Matches(TIME_PATTERN) endTime!: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class ListLeavesQuery {
  @IsOptional() @IsEnum(LeaveStatus) status?: LeaveStatus;
}

export class CreateLeaveDto {
  @IsUUID() staffId!: string;
  @IsString() @MinLength(2) @MaxLength(80) leaveType!: string;
  @IsString() @Matches(DATE_PATTERN) startDate!: string;
  @IsString() @Matches(DATE_PATTERN) endDate!: string;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class UpdateLeaveStatusDto {
  @IsEnum(LeaveStatus) status!: LeaveStatus;
}

const SCHEDULE_INCLUDE = {
  staff: { select: { id: true, fullName: true, staffNumber: true, designation: true } },
} satisfies Prisma.StaffScheduleInclude;
const LEAVE_INCLUDE = {
  staff: { select: { id: true, fullName: true, staffNumber: true, designation: true } },
} satisfies Prisma.StaffLeaveInclude;

@Injectable()
export class HrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listSchedules(actor: AuthenticatedUser, q: ListSchedulesQuery) {
    const where: Prisma.StaffScheduleWhereInput = {
      ...(q.staffId ? { staffId: q.staffId } : {}),
      ...(q.from || q.to
        ? {
            shiftDate: {
              ...(q.from ? { gte: parseDateOnly(q.from, "from date") } : {}),
              ...(q.to ? { lte: parseDateOnly(q.to, "to date") } : {}),
            },
          }
        : {}),
    };
    return this.prisma.withRlsContext(actor.id, (tx) =>
      tx.staffSchedule.findMany({
        where,
        orderBy: [{ shiftDate: "asc" }, { startTime: "asc" }],
        take: 500,
        include: SCHEDULE_INCLUDE,
      }),
    );
  }

  async createSchedule(actor: AuthenticatedUser, dto: CreateScheduleDto) {
    if (timeToMinutes(dto.endTime) <= timeToMinutes(dto.startTime)) {
      throw AppException.unprocessable("TIME_RANGE_INVALID", "The end time must be after the start time");
    }
    const shiftDate = parseDateOnly(dto.shiftDate, "shift date");
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const staff = await tx.staffProfile.findUnique({ where: { id: dto.staffId }, select: { id: true } });
      if (!staff) throw AppException.notFound("Staff profile");
      const clash = await tx.staffSchedule.findFirst({
        where: { staffId: dto.staffId, shiftDate, shift: dto.shift },
        select: { id: true },
      });
      if (clash) {
        throw AppException.conflict("SHIFT_EXISTS", "This staff member already has this shift on this date");
      }
      const created = await tx.staffSchedule.create({
        data: {
          staffId: dto.staffId,
          shiftDate,
          shift: dto.shift,
          startTime: dto.startTime,
          endTime: dto.endTime,
          notes: clean(dto.notes),
        },
        include: SCHEDULE_INCLUDE,
      });
      await this.audit.record(
        { actor, action: "hr.create_schedule", resourceType: "staff_schedules", resourceId: created.id, after: created },
        tx,
      );
      return created;
    });
  }

  async deleteSchedule(actor: AuthenticatedUser, id: string) {
    await this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.staffSchedule.findUnique({ where: { id }, include: SCHEDULE_INCLUDE });
      if (!before) throw AppException.notFound("Shift");
      await tx.staffSchedule.delete({ where: { id } });
      await this.audit.record(
        { actor, action: "hr.delete_schedule", resourceType: "staff_schedules", resourceId: id, before },
        tx,
      );
    });
  }

  async listLeaves(actor: AuthenticatedUser, q: ListLeavesQuery) {
    return this.prisma.withRlsContext(actor.id, (tx) =>
      tx.staffLeave.findMany({
        where: q.status ? { status: q.status } : {},
        orderBy: { createdAt: "desc" },
        take: 200,
        include: LEAVE_INCLUDE,
      }),
    );
  }

  async createLeave(actor: AuthenticatedUser, dto: CreateLeaveDto) {
    const startDate = parseDateOnly(dto.startDate, "start date");
    const endDate = parseDateOnly(dto.endDate, "end date");
    if (endDate.getTime() < startDate.getTime()) {
      throw AppException.unprocessable("DATE_RANGE_INVALID", "The leave end date must be on or after the start date");
    }
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const staff = await tx.staffProfile.findUnique({ where: { id: dto.staffId }, select: { id: true } });
      if (!staff) throw AppException.notFound("Staff profile");
      const created = await tx.staffLeave.create({
        data: {
          staffId: dto.staffId,
          leaveType: dto.leaveType.trim(),
          startDate,
          endDate,
          reason: clean(dto.reason),
        },
        include: LEAVE_INCLUDE,
      });
      await this.audit.record(
        { actor, action: "hr.create_leave", resourceType: "staff_leaves", resourceId: created.id, after: created },
        tx,
      );
      return created;
    });
  }

  async updateLeaveStatus(actor: AuthenticatedUser, id: string, dto: UpdateLeaveStatusDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.staffLeave.findUnique({ where: { id }, include: LEAVE_INCLUDE });
      if (!before) throw AppException.notFound("Leave request");
      if (before.status !== LeaveStatus.PENDING) {
        throw AppException.conflict("LEAVE_ALREADY_DECIDED", "This leave request was already decided");
      }
      const after = await tx.staffLeave.update({
        where: { id },
        data: { status: dto.status },
        include: LEAVE_INCLUDE,
      });
      await this.audit.record(
        { actor, action: "hr.decide_leave", resourceType: "staff_leaves", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }
}

@ApiTags("hr")
@ApiBearerAuth()
@Controller("hr")
export class HrController {
  constructor(private readonly service: HrService) {}

  @Get("schedules")
  @RequirePermissions("hr.view")
  @ApiOperation({ summary: "List staff shifts" })
  listSchedules(@CurrentUser() user: AuthenticatedUser, @Query() query: ListSchedulesQuery) {
    return this.service.listSchedules(user, query);
  }

  @Post("schedules")
  @RequirePermissions("hr.manage")
  @ApiOperation({ summary: "Add a shift to the rota" })
  createSchedule(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateScheduleDto) {
    return this.service.createSchedule(user, dto);
  }

  @Delete("schedules/:id")
  @HttpCode(204)
  @RequirePermissions("hr.manage")
  @ApiOperation({ summary: "Remove a shift from the rota" })
  async deleteSchedule(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    await this.service.deleteSchedule(user, id);
  }

  @Get("leaves")
  @RequirePermissions("hr.view")
  @ApiOperation({ summary: "List leave requests" })
  listLeaves(@CurrentUser() user: AuthenticatedUser, @Query() query: ListLeavesQuery) {
    return this.service.listLeaves(user, query);
  }

  @Post("leaves")
  @RequirePermissions("hr.manage")
  @ApiOperation({ summary: "Create a leave request" })
  createLeave(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLeaveDto) {
    return this.service.createLeave(user, dto);
  }

  @Patch("leaves/:id/status")
  @RequirePermissions("hr.manage")
  @ApiOperation({ summary: "Approve or reject a leave request" })
  updateLeave(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateLeaveStatusDto,
  ) {
    return this.service.updateLeaveStatus(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [HrController],
  providers: [HrService],
})
export class HrModule {}
