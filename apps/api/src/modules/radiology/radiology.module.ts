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
import { LabPriority, Prisma, RadiologyOrderStatus } from "@prisma/client";
import { Type } from "class-transformer";
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppException } from "../../common/errors/app.exception";
import { clean, makeNumber, parseDateTime, uniqueTarget } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

export class ListRadiologyQuery {
  @IsOptional() @IsEnum(RadiologyOrderStatus) status?: RadiologyOrderStatus;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class CreateRadiologyOrderDto {
  @IsUUID() patientId!: string;
  @IsString() @MinLength(2) @MaxLength(160) studyName!: string;
  @IsOptional() @IsString() @MaxLength(80) modality?: string;
  @IsOptional() @IsString() @MaxLength(80) bodyPart?: string;
  @IsOptional() @IsEnum(LabPriority) priority?: LabPriority;
  @IsOptional() @IsString() @MaxLength(2000) clinicalNotes?: string;
}

export class ScheduleRadiologyDto {
  @IsString() scheduledAt!: string;
}

export class ReportRadiologyDto {
  @IsString() @MinLength(2) @MaxLength(8000) findings!: string;
  @IsOptional() @IsString() @MaxLength(4000) impression?: string;
}

export class CancelRadiologyDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

const INCLUDE = {
  patient: {
    select: { id: true, medicalRecordNumber: true, firstName: true, lastName: true, phone: true, gender: true, dateOfBirth: true },
  },
  orderedBy: { select: { id: true, fullName: true } },
  reportedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.RadiologyOrderInclude;

@Injectable()
export class RadiologyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthenticatedUser, q: ListRadiologyQuery) {
    const where: Prisma.RadiologyOrderWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? {
            OR: [
              { orderNumber: { contains: q.search, mode: "insensitive" } },
              { studyName: { contains: q.search, mode: "insensitive" } },
              { patient: { firstName: { contains: q.search, mode: "insensitive" } } },
              { patient: { lastName: { contains: q.search, mode: "insensitive" } } },
              { patient: { medicalRecordNumber: { contains: q.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [items, total] = await Promise.all([
        tx.radiologyOrder.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: INCLUDE,
        }),
        tx.radiologyOrder.count({ where }),
      ]);
      return { items, total, page, pageSize };
    });
  }

  async get(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.radiologyOrder.findUnique({ where: { id }, include: INCLUDE }),
    );
    if (!row) throw AppException.notFound("Radiology order");
    return row;
  }

  async create(actor: AuthenticatedUser, dto: CreateRadiologyOrderDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: dto.patientId, deletedAt: null }, select: { id: true } });
      if (!patient) throw AppException.notFound("Patient");
      let created: { id: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          created = await tx.radiologyOrder.create({
            data: {
              orderNumber: makeNumber("RAD"),
              patientId: dto.patientId,
              orderedById: actor.id,
              studyName: dto.studyName.trim(),
              modality: clean(dto.modality),
              bodyPart: clean(dto.bodyPart),
              priority: dto.priority ?? LabPriority.ROUTINE,
              clinicalNotes: clean(dto.clinicalNotes),
            },
            select: { id: true },
          });
          break;
        } catch (error) {
          if (uniqueTarget(error).includes("order_number") && attempt < 5) continue;
          throw error;
        }
      }
      if (!created) throw AppException.conflict("ORDER_NUMBER_FAILED", "Could not make an order number. Try again.");
      const after = await tx.radiologyOrder.findUniqueOrThrow({ where: { id: created.id }, include: INCLUDE });
      await this.audit.record(
        { actor, action: "radiology.order", resourceType: "radiology_orders", resourceId: created.id, after },
        tx,
      );
      return after;
    });
  }

  async schedule(actor: AuthenticatedUser, id: string, dto: ScheduleRadiologyDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM radiology_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.radiologyOrder.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Radiology order");
      if (before.status !== RadiologyOrderStatus.ORDERED && before.status !== RadiologyOrderStatus.SCHEDULED) {
        throw AppException.conflict("RADIOLOGY_STATUS_INVALID", "Only an ordered study can be scheduled");
      }
      const after = await tx.radiologyOrder.update({
        where: { id },
        data: { status: RadiologyOrderStatus.SCHEDULED, scheduledAt: parseDateTime(dto.scheduledAt, "scheduled time") },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "radiology.schedule", resourceType: "radiology_orders", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }

  async perform(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM radiology_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.radiologyOrder.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Radiology order");
      if (before.status !== RadiologyOrderStatus.ORDERED && before.status !== RadiologyOrderStatus.SCHEDULED) {
        throw AppException.conflict("RADIOLOGY_STATUS_INVALID", "This study cannot be marked performed now");
      }
      const after = await tx.radiologyOrder.update({
        where: { id },
        data: {
          status: RadiologyOrderStatus.REPORT_PENDING,
          performedAt: new Date(),
          scheduledAt: before.scheduledAt ?? new Date(),
        },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "radiology.perform", resourceType: "radiology_orders", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }

  async report(actor: AuthenticatedUser, id: string, dto: ReportRadiologyDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM radiology_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.radiologyOrder.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Radiology order");
      if (before.status === RadiologyOrderStatus.COMPLETED || before.status === RadiologyOrderStatus.CANCELLED) {
        throw AppException.conflict("RADIOLOGY_STATUS_INVALID", "This study is already closed");
      }
      const after = await tx.radiologyOrder.update({
        where: { id },
        data: {
          status: RadiologyOrderStatus.COMPLETED,
          findings: dto.findings.trim(),
          impression: clean(dto.impression),
          reportedById: actor.id,
          performedAt: before.performedAt ?? new Date(),
        },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "radiology.report", resourceType: "radiology_orders", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }

  async cancel(actor: AuthenticatedUser, id: string, dto: CancelRadiologyDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM radiology_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.radiologyOrder.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Radiology order");
      if (before.status === RadiologyOrderStatus.COMPLETED || before.status === RadiologyOrderStatus.CANCELLED) {
        throw AppException.conflict("RADIOLOGY_STATUS_INVALID", "This study is already closed");
      }
      const after = await tx.radiologyOrder.update({
        where: { id },
        data: { status: RadiologyOrderStatus.CANCELLED, cancelledReason: clean(dto.reason) },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "radiology.cancel", resourceType: "radiology_orders", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }
}

@ApiTags("radiology")
@ApiBearerAuth()
@Controller("radiology-orders")
export class RadiologyController {
  constructor(private readonly service: RadiologyService) {}

  @Get()
  @RequirePermissions("radiology.view")
  @ApiOperation({ summary: "List imaging orders" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListRadiologyQuery) {
    return this.service.list(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Get(":id")
  @RequirePermissions("radiology.view")
  @ApiOperation({ summary: "One imaging order" })
  get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.get(user, id);
  }

  @Post()
  @RequirePermissions("radiology.create")
  @ApiOperation({ summary: "Order an imaging study" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateRadiologyOrderDto) {
    return this.service.create(user, dto);
  }

  @Patch(":id/schedule")
  @RequirePermissions("radiology.perform")
  @ApiOperation({ summary: "Schedule an imaging study" })
  schedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ScheduleRadiologyDto,
  ) {
    return this.service.schedule(user, id, dto);
  }

  @Patch(":id/perform")
  @RequirePermissions("radiology.perform")
  @ApiOperation({ summary: "Record a performed study" })
  perform(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.perform(user, id);
  }

  @Patch(":id/report")
  @RequirePermissions("radiology.report")
  @ApiOperation({ summary: "Write the radiology report and complete the study" })
  report(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ReportRadiologyDto,
  ) {
    return this.service.report(user, id, dto);
  }

  @Patch(":id/cancel")
  @RequirePermissions("radiology.create")
  @ApiOperation({ summary: "Cancel an imaging order" })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: CancelRadiologyDto,
  ) {
    return this.service.cancel(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [RadiologyController],
  providers: [RadiologyService],
})
export class RadiologyModule {}
