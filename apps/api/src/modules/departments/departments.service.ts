import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "../audit/audit.service";
import type { CreateDepartmentDto, UpdateDepartmentDto } from "./dto/department.dto";

/** Columns that are safe to return and to audit. */
const DEPARTMENT_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  headOfDepartmentId: true,
  phone: true,
  location: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DepartmentSelect;

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(input: { includeInactive: boolean; search?: string }) {
    return this.prisma.department.findMany({
      where: {
        deletedAt: null,
        ...(input.includeInactive ? {} : { isActive: true }),
        ...(input.search
          ? {
              OR: [
                { name: { contains: input.search, mode: "insensitive" } },
                { code: { contains: input.search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: { ...DEPARTMENT_SELECT, _count: { select: { rooms: true, members: true } } },
    });
  }

  async findOne(id: string) {
    const department = await this.prisma.department.findFirst({
      where: { id, deletedAt: null },
      select: { ...DEPARTMENT_SELECT, _count: { select: { rooms: true, members: true } } },
    });
    if (!department) throw AppException.notFound("Department");
    return department;
  }

  async create(actor: AuthenticatedUser, dto: CreateDepartmentDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const existing = await tx.department.findFirst({
        where: { code: dto.code },
        select: { id: true, deletedAt: true },
      });
      if (existing) {
        if (existing.deletedAt === null) {
          throw AppException.conflict("DEPARTMENT_CODE_TAKEN", "A department with this code already exists");
        }
        throw AppException.conflict(
          "DEPARTMENT_CODE_ARCHIVED",
          "This code belongs to an archived department. Restore it or choose another code.",
        );
      }

      const created = await tx.department.create({
        data: {
          code: dto.code,
          name: dto.name,
          description: dto.description ?? null,
          headOfDepartmentId: dto.headOfDepartmentId ?? null,
          phone: dto.phone ?? null,
          location: dto.location ?? null,
          isActive: dto.isActive ?? true,
        },
        select: DEPARTMENT_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "departments.create",
          resourceType: "departments",
          resourceId: created.id,
          after: created,
        },
        tx,
      );

      return created;
    });
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateDepartmentDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.department.findFirst({
        where: { id, deletedAt: null },
        select: DEPARTMENT_SELECT,
      });
      if (!before) throw AppException.notFound("Department");

      if (dto.code && dto.code !== before.code) {
        const clash = await tx.department.findFirst({
          where: { code: dto.code, id: { not: id } },
          select: { id: true },
        });
        if (clash) {
          throw AppException.conflict("DEPARTMENT_CODE_TAKEN", "A department with this code already exists");
        }
      }

      const after = await tx.department.update({
        where: { id },
        data: {
          code: dto.code,
          name: dto.name,
          description: dto.description,
          headOfDepartmentId: dto.headOfDepartmentId,
          phone: dto.phone,
          location: dto.location,
          isActive: dto.isActive,
        },
        select: DEPARTMENT_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "departments.update",
          resourceType: "departments",
          resourceId: id,
          before,
          after,
        },
        tx,
      );

      return after;
    });
  }

  /**
   * Soft delete. Rooms stay attached to the department; the department becomes
   * inactive so existing admissions keep a valid reference.
   */
  async archive(actor: AuthenticatedUser, id: string): Promise<void> {
    await this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.department.findFirst({
        where: { id, deletedAt: null },
        select: DEPARTMENT_SELECT,
      });
      if (!before) throw AppException.notFound("Department");

      const activeRooms = await tx.room.count({
        where: { departmentId: id, deletedAt: null, isActive: true },
      });
      if (activeRooms > 0) {
        throw AppException.conflict(
          "DEPARTMENT_HAS_ROOMS",
          "Deactivate or move the rooms of this department first",
        );
      }

      const after = await tx.department.update({
        where: { id },
        data: { isActive: false, deletedAt: new Date() },
        select: DEPARTMENT_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "departments.archive",
          resourceType: "departments",
          resourceId: id,
          before,
          after,
        },
        tx,
      );
    });
  }
}
