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
import { LabOrderStatus, LabPriority, Prisma } from "@prisma/client";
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
import { clean, makeNumber, uniqueTarget } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

export class ListLabQuery {
  @IsOptional() @IsEnum(LabOrderStatus) status?: LabOrderStatus;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class CreateLabOrderDto {
  @IsUUID() patientId!: string;
  @IsString() @MinLength(2) @MaxLength(160) testName!: string;
  @IsOptional() @IsString() @MaxLength(80) specimenType?: string;
  @IsOptional() @IsEnum(LabPriority) priority?: LabPriority;
  @IsOptional() @IsString() @MaxLength(2000) clinicalNotes?: string;
}

export class EnterLabResultDto {
  @IsString() @MinLength(1) @MaxLength(500) resultValue!: string;
  @IsOptional() @IsString() @MaxLength(200) referenceRange?: string;
  @IsOptional() @IsString() @MaxLength(2000) resultNotes?: string;
}

export class CancelLabOrderDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

const INCLUDE = {
  patient: {
    select: { id: true, medicalRecordNumber: true, firstName: true, lastName: true, phone: true, gender: true, dateOfBirth: true },
  },
  orderedBy: { select: { id: true, fullName: true } },
  verifiedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.LabOrderInclude;

@Injectable()
export class LabService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthenticatedUser, q: ListLabQuery) {
    const where: Prisma.LabOrderWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? {
            OR: [
              { orderNumber: { contains: q.search, mode: "insensitive" } },
              { testName: { contains: q.search, mode: "insensitive" } },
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
        tx.labOrder.findMany({
          where,
          orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: INCLUDE,
        }),
        tx.labOrder.count({ where }),
      ]);
      return { items, total, page, pageSize };
    });
  }

  async get(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.labOrder.findUnique({ where: { id }, include: INCLUDE }),
    );
    if (!row) throw AppException.notFound("Lab order");
    return row;
  }

  async create(actor: AuthenticatedUser, dto: CreateLabOrderDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: dto.patientId, deletedAt: null }, select: { id: true } });
      if (!patient) throw AppException.notFound("Patient");
      let created: { id: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          created = await tx.labOrder.create({
            data: {
              orderNumber: makeNumber("LAB"),
              patientId: dto.patientId,
              orderedById: actor.id,
              testName: dto.testName.trim(),
              specimenType: clean(dto.specimenType),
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
      const after = await tx.labOrder.findUniqueOrThrow({ where: { id: created.id }, include: INCLUDE });
      await this.audit.record(
        { actor, action: "laboratory.order", resourceType: "lab_orders", resourceId: created.id, after },
        tx,
      );
      return after;
    });
  }

  async collect(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM lab_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.labOrder.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Lab order");
      if (before.status !== LabOrderStatus.ORDERED) {
        throw AppException.conflict("LAB_STATUS_INVALID", "Only an ordered lab test can be marked collected");
      }
      const after = await tx.labOrder.update({
        where: { id },
        data: { status: LabOrderStatus.SAMPLE_COLLECTED, collectedAt: new Date() },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "laboratory.collect_sample", resourceType: "lab_orders", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }

  async enterResult(actor: AuthenticatedUser, id: string, dto: EnterLabResultDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM lab_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.labOrder.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Lab order");
      if (before.status !== LabOrderStatus.SAMPLE_COLLECTED && before.status !== LabOrderStatus.IN_ANALYSIS) {
        throw AppException.conflict("LAB_STATUS_INVALID", "A collected sample is needed before entering a result");
      }
      const after = await tx.labOrder.update({
        where: { id },
        data: {
          status: LabOrderStatus.IN_ANALYSIS,
          resultValue: dto.resultValue.trim(),
          referenceRange: clean(dto.referenceRange),
          resultNotes: clean(dto.resultNotes),
        },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "laboratory.enter_result", resourceType: "lab_orders", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }

  async verify(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM lab_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.labOrder.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Lab order");
      if (!before.resultValue) {
        throw AppException.unprocessable("LAB_RESULT_MISSING", "Enter the result before verifying it");
      }
      if (before.status === LabOrderStatus.COMPLETED || before.status === LabOrderStatus.CANCELLED) {
        throw AppException.conflict("LAB_STATUS_INVALID", "This lab order is already closed");
      }
      const after = await tx.labOrder.update({
        where: { id },
        data: { status: LabOrderStatus.COMPLETED, verifiedById: actor.id, completedAt: new Date() },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "laboratory.verify_result", resourceType: "lab_orders", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }

  async cancel(actor: AuthenticatedUser, id: string, dto: CancelLabOrderDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM lab_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.labOrder.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Lab order");
      if (before.status === LabOrderStatus.COMPLETED || before.status === LabOrderStatus.CANCELLED) {
        throw AppException.conflict("LAB_STATUS_INVALID", "This lab order is already closed");
      }
      const after = await tx.labOrder.update({
        where: { id },
        data: { status: LabOrderStatus.CANCELLED, cancelledReason: clean(dto.reason) },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "laboratory.cancel", resourceType: "lab_orders", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }
}

@ApiTags("laboratory")
@ApiBearerAuth()
@Controller("lab-orders")
export class LabController {
  constructor(private readonly service: LabService) {}

  @Get()
  @RequirePermissions("laboratory.view")
  @ApiOperation({ summary: "List lab orders" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListLabQuery) {
    return this.service.list(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Get(":id")
  @RequirePermissions("laboratory.view")
  @ApiOperation({ summary: "One lab order" })
  get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.get(user, id);
  }

  @Post()
  @RequirePermissions("laboratory.create")
  @ApiOperation({ summary: "Order a lab test" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLabOrderDto) {
    return this.service.create(user, dto);
  }

  @Patch(":id/collect")
  @RequirePermissions("laboratory.collect_sample")
  @ApiOperation({ summary: "Record sample collection" })
  collect(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.collect(user, id);
  }

  @Patch(":id/result")
  @RequirePermissions("laboratory.enter_result")
  @ApiOperation({ summary: "Enter a lab result" })
  result(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: EnterLabResultDto,
  ) {
    return this.service.enterResult(user, id, dto);
  }

  @Patch(":id/verify")
  @RequirePermissions("laboratory.verify_result")
  @ApiOperation({ summary: "Verify and release a lab result" })
  verify(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.verify(user, id);
  }

  @Patch(":id/cancel")
  @RequirePermissions("laboratory.create")
  @ApiOperation({ summary: "Cancel a lab order" })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: CancelLabOrderDto,
  ) {
    return this.service.cancel(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [LabController],
  providers: [LabService],
})
export class LabModule {}
