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
import { PrescriptionStatus, Prisma } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppException } from "../../common/errors/app.exception";
import { clean, makeNumber, uniqueTarget } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

export class ListPrescriptionsQuery {
  @IsOptional() @IsEnum(PrescriptionStatus) status?: PrescriptionStatus;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class PrescriptionItemDto {
  @IsString() @MinLength(2) @MaxLength(160) medicationName!: string;
  @IsString() @MinLength(1) @MaxLength(100) dosage!: string;
  @IsString() @MinLength(1) @MaxLength(100) frequency!: string;
  @IsOptional() @IsString() @MaxLength(80) duration?: string;
  @IsInt() @Min(1) @Max(10000) quantity!: number;
  @IsOptional() @IsString() @MaxLength(500) instructions?: string;
}

export class CreatePrescriptionDto {
  @IsUUID() patientId!: string;
  @IsOptional() @IsUUID() prescribedById?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PrescriptionItemDto)
  items!: PrescriptionItemDto[];
}

export class CancelPrescriptionDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

const INCLUDE = {
  patient: {
    select: { id: true, medicalRecordNumber: true, firstName: true, lastName: true, phone: true, gender: true, dateOfBirth: true },
  },
  prescribedBy: { select: { id: true, fullName: true } },
  dispensedBy: { select: { id: true, fullName: true } },
  items: { orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.PrescriptionInclude;

@Injectable()
export class PharmacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthenticatedUser, q: ListPrescriptionsQuery) {
    const where: Prisma.PrescriptionWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? {
            OR: [
              { prescriptionNumber: { contains: q.search, mode: "insensitive" } },
              { patient: { firstName: { contains: q.search, mode: "insensitive" } } },
              { patient: { lastName: { contains: q.search, mode: "insensitive" } } },
              { patient: { medicalRecordNumber: { contains: q.search, mode: "insensitive" } } },
              { items: { some: { medicationName: { contains: q.search, mode: "insensitive" } } } },
            ],
          }
        : {}),
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [items, total] = await Promise.all([
        tx.prescription.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: INCLUDE,
        }),
        tx.prescription.count({ where }),
      ]);
      return { items, total, page, pageSize };
    });
  }

  async get(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.prescription.findUnique({ where: { id }, include: INCLUDE }),
    );
    if (!row) throw AppException.notFound("Prescription");
    return row;
  }

  async create(actor: AuthenticatedUser, dto: CreatePrescriptionDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: dto.patientId, deletedAt: null }, select: { id: true } });
      if (!patient) throw AppException.notFound("Patient");
      const prescriberId = dto.prescribedById ?? actor.id;
      const prescriber = await tx.user.findFirst({
        where: { id: prescriberId, isActive: true, deletedAt: null, roles: { some: { role: { slug: "doctor" } } } },
        select: { id: true },
      });
      if (!prescriber) throw AppException.unprocessable("DOCTOR_NOT_FOUND", "The prescribing doctor was not found");
      let created: { id: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          created = await tx.prescription.create({
            data: {
              prescriptionNumber: makeNumber("RX"),
              patientId: dto.patientId,
              prescribedById: prescriberId,
              notes: clean(dto.notes),
              items: {
                create: dto.items.map((item) => ({
                  medicationName: item.medicationName.trim(),
                  dosage: item.dosage.trim(),
                  frequency: item.frequency.trim(),
                  duration: clean(item.duration),
                  quantity: item.quantity,
                  instructions: clean(item.instructions),
                })),
              },
            },
            select: { id: true },
          });
          break;
        } catch (error) {
          if (uniqueTarget(error).includes("prescription_number") && attempt < 5) continue;
          throw error;
        }
      }
      if (!created) throw AppException.conflict("PRESCRIPTION_NUMBER_FAILED", "Could not make a prescription number. Try again.");
      const after = await tx.prescription.findUniqueOrThrow({ where: { id: created.id }, include: INCLUDE });
      await this.audit.record(
        { actor, action: "pharmacy.prescribe", resourceType: "prescriptions", resourceId: created.id, after },
        tx,
      );
      return after;
    });
  }

  async dispense(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM prescriptions WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.prescription.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Prescription");
      if (before.status !== PrescriptionStatus.PENDING) {
        throw AppException.conflict("PRESCRIPTION_STATUS_INVALID", "Only a pending prescription can be dispensed");
      }
      const after = await tx.prescription.update({
        where: { id },
        data: { status: PrescriptionStatus.DISPENSED, dispensedById: actor.id, dispensedAt: new Date() },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "pharmacy.dispense", resourceType: "prescriptions", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }

  async cancel(actor: AuthenticatedUser, id: string, dto: CancelPrescriptionDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await tx.$queryRaw`SELECT id FROM prescriptions WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.prescription.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Prescription");
      if (before.status !== PrescriptionStatus.PENDING) {
        throw AppException.conflict("PRESCRIPTION_STATUS_INVALID", "Only a pending prescription can be cancelled");
      }
      const after = await tx.prescription.update({
        where: { id },
        data: { status: PrescriptionStatus.CANCELLED, notes: clean(dto.reason) ? `Cancelled: ${dto.reason}` : before.notes },
        include: INCLUDE,
      });
      await this.audit.record(
        { actor, action: "pharmacy.cancel", resourceType: "prescriptions", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }
}

@ApiTags("pharmacy")
@ApiBearerAuth()
@Controller("prescriptions")
export class PharmacyController {
  constructor(private readonly service: PharmacyService) {}

  @Get()
  @RequirePermissions("pharmacy.view")
  @ApiOperation({ summary: "List prescriptions" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListPrescriptionsQuery) {
    return this.service.list(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Get(":id")
  @RequirePermissions("pharmacy.view")
  @ApiOperation({ summary: "One prescription with items" })
  get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.get(user, id);
  }

  @Post()
  @RequirePermissions("pharmacy.prescribe")
  @ApiOperation({ summary: "Write a prescription" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePrescriptionDto) {
    return this.service.create(user, dto);
  }

  @Patch(":id/dispense")
  @RequirePermissions("pharmacy.dispense")
  @ApiOperation({ summary: "Dispense a prescription" })
  dispense(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.dispense(user, id);
  }

  @Patch(":id/cancel")
  @RequirePermissions("pharmacy.prescribe")
  @ApiOperation({ summary: "Cancel a pending prescription" })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: CancelPrescriptionDto,
  ) {
    return this.service.cancel(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [PharmacyController],
  providers: [PharmacyService],
})
export class PharmacyModule {}
