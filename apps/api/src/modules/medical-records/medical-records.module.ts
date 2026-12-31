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
import { MedicalRecordType, Prisma } from "@prisma/client";
import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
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
import { clean, parseDateTime } from "../../common/clinical.utils";
import { PrismaService } from "../../database/prisma.service";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";

export class ListRecordsQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID() patientId?: string;
  @IsOptional() @IsUUID() doctorId?: string;
  @IsOptional() @IsEnum(MedicalRecordType) recordType?: MedicalRecordType;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class CreateMedicalRecordDto {
  @IsUUID() patientId!: string;
  @IsOptional() @IsUUID() doctorId?: string;
  @IsOptional() @IsEnum(MedicalRecordType) recordType?: MedicalRecordType;
  @IsOptional() @IsString() @MaxLength(500) diagnosis?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(120, { each: true }) symptoms?: string[];
  @IsOptional() vitals?: Record<string, unknown>;
  @IsString() @MinLength(2) @MaxLength(8000) notes!: string;
  @IsOptional() @IsString() @MaxLength(4000) treatmentPlan?: string;
  @IsOptional() @IsString() followUpDate?: string;
  @IsOptional() @IsBoolean() isConfidential?: boolean;
}

export class UpdateMedicalRecordDto {
  @IsOptional() @IsEnum(MedicalRecordType) recordType?: MedicalRecordType;
  @IsOptional() @IsString() @MaxLength(500) diagnosis?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(120, { each: true }) symptoms?: string[];
  @IsOptional() vitals?: Record<string, unknown>;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(8000) notes?: string;
  @IsOptional() @IsString() @MaxLength(4000) treatmentPlan?: string;
  @IsOptional() @IsString() followUpDate?: string;
  @IsOptional() @IsBoolean() isConfidential?: boolean;
}

const RECORD_INCLUDE = {
  patient: {
    select: {
      id: true,
      medicalRecordNumber: true,
      firstName: true,
      lastName: true,
      phone: true,
      gender: true,
      dateOfBirth: true,
    },
  },
  doctor: { select: { id: true, fullName: true, staffNumber: true } },
} satisfies Prisma.MedicalRecordInclude;

@Injectable()
export class MedicalRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthenticatedUser, q: ListRecordsQuery) {
    const where: Prisma.MedicalRecordWhereInput = {
      deletedAt: null,
      ...(q.patientId ? { patientId: q.patientId } : {}),
      ...(q.doctorId ? { doctorId: q.doctorId } : {}),
      ...(q.recordType ? { recordType: q.recordType } : {}),
      ...(q.search
        ? {
            OR: [
              { diagnosis: { contains: q.search, mode: "insensitive" } },
              { notes: { contains: q.search, mode: "insensitive" } },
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
        tx.medicalRecord.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: RECORD_INCLUDE,
        }),
        tx.medicalRecord.count({ where }),
      ]);
      return { items, total, page, pageSize };
    });
  }

  async get(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.medicalRecord.findFirst({ where: { id, deletedAt: null }, include: RECORD_INCLUDE }),
    );
    if (!row) throw AppException.notFound("Medical record");
    return row;
  }

  async patientRecords(actor: AuthenticatedUser, patientId: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: patientId, deletedAt: null }, select: { id: true } });
      if (!patient) throw AppException.notFound("Patient");
      return tx.medicalRecord.findMany({
        where: { patientId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        include: RECORD_INCLUDE,
      });
    });
  }

  async create(actor: AuthenticatedUser, dto: CreateMedicalRecordDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({ where: { id: dto.patientId, deletedAt: null }, select: { id: true } });
      if (!patient) throw AppException.notFound("Patient");
      const doctorId = dto.doctorId ?? actor.id;
      const doctor = await tx.user.findFirst({
        where: { id: doctorId, isActive: true, deletedAt: null, roles: { some: { role: { slug: "doctor" } } } },
        select: { id: true },
      });
      if (!doctor) throw AppException.unprocessable("DOCTOR_NOT_FOUND", "The doctor was not found");
      const created = await tx.medicalRecord.create({
        data: {
          patientId: dto.patientId,
          doctorId,
          recordType: dto.recordType ?? MedicalRecordType.CONSULTATION,
          diagnosis: clean(dto.diagnosis),
          symptoms: dto.symptoms ?? [],
          vitals: (dto.vitals ?? undefined) as Prisma.InputJsonValue | undefined,
          notes: dto.notes.trim(),
          treatmentPlan: clean(dto.treatmentPlan),
          followUpDate: dto.followUpDate ? parseDateTime(dto.followUpDate, "follow-up date") : null,
          isConfidential: dto.isConfidential ?? false,
        },
        include: RECORD_INCLUDE,
      });
      await this.audit.record(
        { actor, action: "medical_records.create", resourceType: "medical_records", resourceId: created.id, after: created },
        tx,
      );
      return created;
    });
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateMedicalRecordDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.medicalRecord.findFirst({ where: { id, deletedAt: null }, include: RECORD_INCLUDE });
      if (!before) throw AppException.notFound("Medical record");
      const after = await tx.medicalRecord.update({
        where: { id },
        data: {
          ...(dto.recordType !== undefined ? { recordType: dto.recordType } : {}),
          ...(dto.diagnosis !== undefined ? { diagnosis: clean(dto.diagnosis) } : {}),
          ...(dto.symptoms !== undefined ? { symptoms: dto.symptoms } : {}),
          ...(dto.vitals !== undefined ? { vitals: dto.vitals as Prisma.InputJsonValue } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes.trim() } : {}),
          ...(dto.treatmentPlan !== undefined ? { treatmentPlan: clean(dto.treatmentPlan) } : {}),
          ...(dto.followUpDate !== undefined
            ? { followUpDate: dto.followUpDate ? parseDateTime(dto.followUpDate, "follow-up date") : null }
            : {}),
          ...(dto.isConfidential !== undefined ? { isConfidential: dto.isConfidential } : {}),
        },
        include: RECORD_INCLUDE,
      });
      await this.audit.record(
        { actor, action: "medical_records.update", resourceType: "medical_records", resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }
}

@ApiTags("medical-records")
@ApiBearerAuth()
@Controller("medical-records")
export class MedicalRecordsController {
  constructor(private readonly service: MedicalRecordsService) {}

  @Get()
  @RequirePermissions("medical_records.view")
  @ApiOperation({ summary: "List medical records with filters and pagination" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListRecordsQuery) {
    return this.service.list(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Get("patients/:patientId")
  @RequirePermissions("medical_records.view")
  @ApiOperation({ summary: "Medical record history for one patient" })
  patientRecords(
    @CurrentUser() user: AuthenticatedUser,
    @Param("patientId", new ParseUUIDPipe()) patientId: string,
  ) {
    return this.service.patientRecords(user, patientId);
  }

  @Get(":id")
  @RequirePermissions("medical_records.view")
  @ApiOperation({ summary: "One medical record" })
  get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.get(user, id);
  }

  @Post()
  @RequirePermissions("medical_records.create")
  @ApiOperation({ summary: "Create a clinical note" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateMedicalRecordDto) {
    return this.service.create(user, dto);
  }

  @Patch(":id")
  @RequirePermissions("medical_records.update")
  @ApiOperation({ summary: "Amend a clinical note" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateMedicalRecordDto,
  ) {
    return this.service.update(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [MedicalRecordsController],
  providers: [MedicalRecordsService],
})
export class MedicalRecordsModule {}
