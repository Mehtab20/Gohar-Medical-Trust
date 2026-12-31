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
import { EmploymentType, Prisma, ShiftType, StaffStatus } from "@prisma/client";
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

export class ListStaffQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsEnum(StaffStatus) status?: StaffStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class CreateStaffDto {
  @IsOptional() @IsString() @MaxLength(40) staffNumber?: string;
  @IsString() @MinLength(2) @MaxLength(160) fullName!: string;
  @IsString() @MinLength(2) @MaxLength(120) designation!: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsEnum(EmploymentType) employmentType?: EmploymentType;
  @IsOptional() @IsEnum(ShiftType) shiftPreference?: ShiftType;
  @IsOptional() @IsString() joinDate?: string;
  @IsOptional() @IsString() @MaxLength(80) licenseNumber?: string;
  @IsOptional() @IsEnum(StaffStatus) status?: StaffStatus;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsUUID() userId?: string;
}

export class UpdateStaffDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) fullName?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) designation?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsEnum(EmploymentType) employmentType?: EmploymentType;
  @IsOptional() @IsEnum(ShiftType) shiftPreference?: ShiftType;
  @IsOptional() @IsString() joinDate?: string;
  @IsOptional() @IsString() @MaxLength(80) licenseNumber?: string;
  @IsOptional() @IsEnum(StaffStatus) status?: StaffStatus;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsUUID() userId?: string;
}

const INCLUDE = {
  department: { select: { id: true, code: true, name: true } },
} satisfies Prisma.StaffProfileInclude;

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthenticatedUser, q: ListStaffQuery) {
    const where: Prisma.StaffProfileWhereInput = {
      ...(q.departmentId ? { departmentId: q.departmentId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.search
        ? {
            OR: [
              { fullName: { contains: q.search, mode: "insensitive" } },
              { staffNumber: { contains: q.search, mode: "insensitive" } },
              { designation: { contains: q.search, mode: "insensitive" } },
              { phone: { contains: q.search, mode: "insensitive" } },
              { email: { contains: q.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [items, total] = await Promise.all([
        tx.staffProfile.findMany({
          where,
          orderBy: { fullName: "asc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: INCLUDE,
        }),
        tx.staffProfile.count({ where }),
      ]);
      return { items, total, page, pageSize };
    });
  }

  async options(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [staff, departments] = await Promise.all([
        tx.staffProfile.findMany({
          orderBy: { fullName: "asc" },
          select: { id: true, fullName: true, staffNumber: true, designation: true, departmentId: true, status: true },
        }),
        tx.department.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: { name: "asc" },
          select: { id: true, code: true, name: true },
        }),
      ]);
      return { staff, departments };
    });
  }

  async get(actor: AuthenticatedUser, id: string) {
    const row = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.staffProfile.findUnique({ where: { id }, include: INCLUDE }),
    );
    if (!row) throw AppException.notFound("Staff profile");
    return row;
  }

  async create(actor: AuthenticatedUser, dto: CreateStaffDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      if (dto.departmentId) await assertDepartment(tx, dto.departmentId);
      if (dto.userId) await assertUserLink(tx, dto.userId, null);
      let created: { id: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          created = await tx.staffProfile.create({
            data: {
              staffNumber: dto.staffNumber?.trim().toUpperCase() || makeNumber("STF"),
              fullName: dto.fullName.trim(),
              designation: dto.designation.trim(),
              departmentId: dto.departmentId ?? null,
              email: clean(dto.email)?.toLowerCase() ?? null,
              phone: clean(dto.phone),
              employmentType: dto.employmentType ?? EmploymentType.FULL_TIME,
              shiftPreference: dto.shiftPreference ?? ShiftType.MORNING,
              joinDate: dto.joinDate ? parseDateTime(dto.joinDate, "join date") : new Date(),
              licenseNumber: clean(dto.licenseNumber),
              status: dto.status ?? StaffStatus.ACTIVE,
              notes: clean(dto.notes),
              userId: dto.userId ?? null,
            },
            select: { id: true },
          });
          break;
        } catch (error) {
          const target = uniqueTarget(error);
          if (target.includes("staff_number") && !dto.staffNumber && attempt < 5) continue;
          if (target.includes("staff_number")) {
            throw AppException.conflict("STAFF_NUMBER_TAKEN", "A staff profile with this number already exists");
          }
          if (target.includes("user_id")) {
            throw AppException.conflict("USER_ALREADY_LINKED", "This user account is linked to another staff profile");
          }
          throw error;
        }
      }
      if (!created) throw AppException.conflict("STAFF_NUMBER_FAILED", "Could not make a staff number. Try again.");
      const after = await tx.staffProfile.findUniqueOrThrow({ where: { id: created.id }, include: INCLUDE });
      await this.audit.record(
        { actor, action: "staff.create", resourceType: "staff_profiles", resourceId: created.id, after },
        tx,
      );
      return after;
    });
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateStaffDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.staffProfile.findUnique({ where: { id }, include: INCLUDE });
      if (!before) throw AppException.notFound("Staff profile");
      if (dto.departmentId) await assertDepartment(tx, dto.departmentId);
      if (dto.userId) await assertUserLink(tx, dto.userId, id);
      try {
        const data: Prisma.StaffProfileUncheckedUpdateInput = {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.designation !== undefined ? { designation: dto.designation.trim() } : {}),
          ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId || null } : {}),
          ...(dto.email !== undefined ? { email: clean(dto.email)?.toLowerCase() ?? null } : {}),
          ...(dto.phone !== undefined ? { phone: clean(dto.phone) } : {}),
          ...(dto.employmentType !== undefined ? { employmentType: dto.employmentType } : {}),
          ...(dto.shiftPreference !== undefined ? { shiftPreference: dto.shiftPreference } : {}),
          ...(dto.joinDate !== undefined ? { joinDate: parseDateTime(dto.joinDate, "join date") } : {}),
          ...(dto.licenseNumber !== undefined ? { licenseNumber: clean(dto.licenseNumber) } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.notes !== undefined ? { notes: clean(dto.notes) } : {}),
          ...(dto.userId !== undefined ? { userId: dto.userId || null } : {}),
        };
        const after = await tx.staffProfile.update({ where: { id }, data, include: INCLUDE });
        await this.audit.record(
          { actor, action: "staff.update", resourceType: "staff_profiles", resourceId: id, before, after },
          tx,
        );
        return after;
      } catch (error) {
        if (uniqueTarget(error).includes("user_id")) {
          throw AppException.conflict("USER_ALREADY_LINKED", "This user account is linked to another staff profile");
        }
        throw error;
      }
    });
  }
}

async function assertDepartment(tx: Prisma.TransactionClient, id: string) {
  const department = await tx.department.findFirst({ where: { id, deletedAt: null, isActive: true }, select: { id: true } });
  if (!department) throw AppException.unprocessable("DEPARTMENT_NOT_ACTIVE", "The department is not active");
}

async function assertUserLink(tx: Prisma.TransactionClient, userId: string, staffId: string | null) {
  const user = await tx.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true } });
  if (!user) throw AppException.unprocessable("USER_NOT_FOUND", "The user account was not found");
  const existing = await tx.staffProfile.findFirst({
    where: { userId, ...(staffId ? { id: { not: staffId } } : {}) },
    select: { id: true },
  });
  if (existing) throw AppException.conflict("USER_ALREADY_LINKED", "This user account is linked to another staff profile");
}

@ApiTags("staff")
@ApiBearerAuth()
@Controller("staff")
export class StaffController {
  constructor(private readonly service: StaffService) {}

  @Get()
  @RequirePermissions("staff.view")
  @ApiOperation({ summary: "List staff profiles" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListStaffQuery) {
    return this.service.list(user, { ...query, search: query.search?.trim() || undefined });
  }

  @Get("options")
  @RequirePermissions("staff.view")
  @ApiOperation({ summary: "Staff and department lists for forms" })
  options(@CurrentUser() user: AuthenticatedUser) {
    return this.service.options(user);
  }

  @Get(":id")
  @RequirePermissions("staff.view")
  @ApiOperation({ summary: "One staff profile" })
  get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.get(user, id);
  }

  @Post()
  @RequirePermissions("staff.manage")
  @ApiOperation({ summary: "Create a staff profile" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateStaffDto) {
    return this.service.create(user, dto);
  }

  @Patch(":id")
  @RequirePermissions("staff.manage")
  @ApiOperation({ summary: "Update a staff profile" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateStaffDto,
  ) {
    return this.service.update(user, id, dto);
  }
}

@Module({
  imports: [AuditModule],
  controllers: [StaffController],
  providers: [StaffService],
})
export class StaffModule {}
