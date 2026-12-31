import { randomInt } from "node:crypto";
import { Injectable } from "@nestjs/common";
import {
  AdmissionStatus,
  AdmissionType,
  BedStatus,
  Prisma,
  RoomStatus,
  RoomType,
} from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "../audit/audit.service";
import type {
  CreateAdmissionDto,
  DischargeAdmissionDto,
  TransferAdmissionDto,
} from "./dto/adt.dto";

const BED_INCLUDE = {
  room: {
    select: {
      id: true,
      code: true,
      name: true,
      type: true,
      floor: true,
      capacity: true,
      occupiedBeds: true,
      dailyRate: true,
      status: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.BedInclude;

const MOVEMENT_INCLUDE = {
  fromRoom: { select: { id: true, code: true, name: true } },
  fromBed: { select: { id: true, bedCode: true } },
  toRoom: { select: { id: true, code: true, name: true } },
  toBed: { select: { id: true, bedCode: true } },
  performedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.AdmissionMovementInclude;

const ADMISSION_INCLUDE = {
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
  department: { select: { id: true, code: true, name: true } },
  room: { select: { id: true, code: true, name: true, type: true, floor: true } },
  bed: { select: { id: true, bedCode: true, status: true } },
  admittingDoctor: { select: { id: true, fullName: true } },
  admittedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.AdmissionInclude;

const ADMISSION_DETAIL_INCLUDE = {
  ...ADMISSION_INCLUDE,
  movements: {
    orderBy: { occurredAt: "asc" },
    include: MOVEMENT_INCLUDE,
  },
} satisfies Prisma.AdmissionInclude;

const ADMISSION_ATTEMPTS = 6;

@Injectable()
export class AdtService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Counters and per-department occupancy from live beds and admissions. */
  async overview(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [beds, activeAdmissions, activeByType] = await Promise.all([
        tx.bed.findMany({
          where: { isActive: true, room: { isActive: true, deletedAt: null } },
          select: {
            status: true,
            room: {
              select: {
                departmentId: true,
                department: { select: { name: true } },
              },
            },
          },
        }),
        tx.admission.count({ where: { status: AdmissionStatus.ACTIVE } }),
        tx.admission.groupBy({
          by: ["admissionType"],
          where: { status: AdmissionStatus.ACTIVE },
          _count: { _all: true },
        }),
      ]);

      const totalBeds = beds.length;
      const occupiedBeds = beds.filter((bed) => bed.status === BedStatus.OCCUPIED).length;
      const availableBeds = beds.filter((bed) => bed.status === BedStatus.AVAILABLE).length;

      const byDepartment = new Map<
        string,
        { departmentId: string; departmentName: string; totalBeds: number; occupiedBeds: number; availableBeds: number }
      >();
      for (const bed of beds) {
        const entry = byDepartment.get(bed.room.departmentId) ?? {
          departmentId: bed.room.departmentId,
          departmentName: bed.room.department.name,
          totalBeds: 0,
          occupiedBeds: 0,
          availableBeds: 0,
        };
        entry.totalBeds += 1;
        if (bed.status === BedStatus.OCCUPIED) entry.occupiedBeds += 1;
        if (bed.status === BedStatus.AVAILABLE) entry.availableBeds += 1;
        byDepartment.set(bed.room.departmentId, entry);
      }

      const typeCount = (type: AdmissionType) =>
        activeByType.find((row) => row.admissionType === type)?._count._all ?? 0;

      return {
        totalBeds,
        occupiedBeds,
        availableBeds,
        occupancyRate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 1000) / 10 : 0,
        activeAdmissions,
        inpatientAdmissions: typeCount(AdmissionType.INPATIENT),
        outpatientAdmissions: typeCount(AdmissionType.OUTPATIENT),
        departments: [...byDepartment.values()].sort((a, b) =>
          a.departmentName.localeCompare(b.departmentName),
        ),
      };
    });
  }

  async listAdmissions(
    actor: AuthenticatedUser,
    input: {
      status?: "ACTIVE" | "DISCHARGED" | "CANCELLED";
      departmentId?: string;
      search?: string;
      page: number;
      pageSize: number;
    },
  ) {
    const where: Prisma.AdmissionWhereInput = {
      ...(input.status ? { status: input.status as AdmissionStatus } : {}),
      ...(input.departmentId ? { departmentId: input.departmentId } : {}),
      ...(input.search
        ? {
            OR: [
              { admissionNumber: { contains: input.search, mode: "insensitive" } },
              { patient: { firstName: { contains: input.search, mode: "insensitive" } } },
              { patient: { lastName: { contains: input.search, mode: "insensitive" } } },
              { patient: { medicalRecordNumber: { contains: input.search, mode: "insensitive" } } },
              { patient: { phone: { contains: input.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [items, total] = await Promise.all([
        tx.admission.findMany({
          where,
          orderBy: [{ status: "asc" }, { admissionDate: "desc" }],
          skip: (input.page - 1) * input.pageSize,
          take: input.pageSize,
          include: ADMISSION_INCLUDE,
        }),
        tx.admission.count({ where }),
      ]);
      return { items: items.map(serialiseAdmission), total, page: input.page, pageSize: input.pageSize };
    });
  }

  async getAdmission(actor: AuthenticatedUser, id: string) {
    const admission = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.admission.findUnique({ where: { id }, include: ADMISSION_DETAIL_INCLUDE }),
    );
    if (!admission) throw AppException.notFound("Admission");
    return serialiseAdmission(admission);
  }

  async listPatientAdmissions(actor: AuthenticatedUser, patientId: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({
        where: { id: patientId, deletedAt: null },
        select: { id: true },
      });
      if (!patient) throw AppException.notFound("Patient");

      const rows = await tx.admission.findMany({
        where: { patientId },
        orderBy: { admissionDate: "desc" },
        include: ADMISSION_DETAIL_INCLUDE,
      });
      return rows.map(serialiseAdmission);
    });
  }

  async availableBeds(
    actor: AuthenticatedUser,
    input: { departmentId?: string; roomType?: string },
  ) {
    const roomType = input.roomType ? normaliseRoomType(input.roomType) : undefined;
    if (input.roomType && !roomType) {
      throw AppException.unprocessable("ROOM_TYPE_INVALID", "The room type is not valid");
    }

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const beds = await tx.bed.findMany({
        where: {
          isActive: true,
          status: BedStatus.AVAILABLE,
          room: {
            isActive: true,
            deletedAt: null,
            status: { not: RoomStatus.MAINTENANCE },
            ...(input.departmentId ? { departmentId: input.departmentId } : {}),
            ...(roomType ? { type: roomType } : {}),
          },
        },
        orderBy: [{ room: { department: { name: "asc" } } }, { room: { code: "asc" } }, { bedCode: "asc" }],
        include: BED_INCLUDE,
      });

      return beds.map((bed) => ({
        id: bed.id,
        bedCode: bed.bedCode,
        status: bed.status,
        roomId: bed.room.id,
        roomCode: bed.room.code,
        roomName: bed.room.name,
        roomNumber: bed.room.name,
        roomType: bed.room.type.toLowerCase(),
        floor: bed.room.floor,
        departmentId: bed.room.departmentId,
        departmentName: bed.room.department.name,
        capacity: bed.room.capacity,
        occupiedBeds: bed.room.occupiedBeds,
        ratePerDay: bed.room.dailyRate.toFixed(2),
        roomStatus: bed.room.status.toLowerCase(),
      }));
    });
  }

  async admit(actor: AuthenticatedUser, dto: CreateAdmissionDto) {
    const type = dto.admissionType ?? AdmissionType.INPATIENT;
    if (type === AdmissionType.INPATIENT && (!dto.roomId || !dto.bedId)) {
      throw AppException.unprocessable(
        "BED_REQUIRED",
        "Choose a room and bed for an inpatient admission",
      );
    }
    if ((dto.roomId && !dto.bedId) || (!dto.roomId && dto.bedId)) {
      throw AppException.unprocessable("BED_ROOM_REQUIRED", "Choose both a room and a bed");
    }
    let expectedDischargeDate: Date | undefined;
    if (dto.expectedDischargeDate) {
      expectedDischargeDate = new Date(dto.expectedDischargeDate);
      if (Number.isNaN(expectedDischargeDate.getTime())) {
        throw AppException.unprocessable("DATE_INVALID", "The expected discharge date is not valid");
      }
      if (expectedDischargeDate.getTime() < Date.now() - 60_000) {
        throw AppException.unprocessable(
          "DATE_IN_PAST",
          "The expected discharge date cannot be in the past",
        );
      }
    }

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({
        where: { id: dto.patientId, deletedAt: null },
        select: { id: true, status: true },
      });
      if (!patient) throw AppException.notFound("Patient");
      if (patient.status !== "ACTIVE") {
        throw AppException.unprocessable("PATIENT_NOT_ACTIVE", "Only an active patient can be admitted");
      }

      const existing = await tx.admission.findFirst({
        where: { patientId: dto.patientId, status: AdmissionStatus.ACTIVE },
        select: { id: true, admissionNumber: true },
      });
      if (existing) {
        throw AppException.conflict(
          "PATIENT_ALREADY_ADMITTED",
          `This patient already has an active admission (${existing.admissionNumber})`,
        );
      }

      const department = await tx.department.findFirst({
        where: { id: dto.departmentId, deletedAt: null, isActive: true },
        select: { id: true },
      });
      if (!department) {
        throw AppException.unprocessable("DEPARTMENT_NOT_ACTIVE", "The department is not active");
      }

      let room: { id: string; departmentId: string; capacity: number; status: RoomStatus } | null = null;
      let bed: { id: string; roomId: string; status: BedStatus; isActive: boolean } | null = null;
      if (dto.roomId && dto.bedId) {
        room = await tx.room.findFirst({
          where: { id: dto.roomId, deletedAt: null, isActive: true },
          select: { id: true, departmentId: true, capacity: true, status: true },
        });
        if (!room) throw AppException.notFound("Room");
        if (room.departmentId !== dto.departmentId) {
          throw AppException.unprocessable(
            "ROOM_DEPARTMENT_MISMATCH",
            "The room does not belong to the selected department",
          );
        }
        if (room.status === RoomStatus.MAINTENANCE) {
          throw AppException.conflict("ROOM_MAINTENANCE", "The room is under maintenance");
        }
        bed = await tx.bed.findFirst({
          where: { id: dto.bedId, roomId: dto.roomId, isActive: true },
          select: { id: true, roomId: true, status: true, isActive: true },
        });
        if (!bed) throw AppException.notFound("Bed");
        if (bed.status !== BedStatus.AVAILABLE) {
          throw AppException.conflict("BED_NOT_AVAILABLE", "The selected bed is no longer available");
        }
        // Conditional update is the concurrency gate: only one admission can
        // change this bed from AVAILABLE to OCCUPIED.
        const claimed = await tx.bed.updateMany({
          where: { id: dto.bedId, status: BedStatus.AVAILABLE, isActive: true },
          data: { status: BedStatus.OCCUPIED },
        });
        if (claimed.count !== 1) {
          throw AppException.conflict("BED_NOT_AVAILABLE", "The selected bed is no longer available");
        }
      }

      if (dto.admittingDoctorId) {
        const doctor = await tx.user.findFirst({
          where: {
            id: dto.admittingDoctorId,
            isActive: true,
            deletedAt: null,
            roles: { some: { role: { slug: "doctor" } } },
          },
          select: { id: true },
        });
        if (!doctor) {
          throw AppException.unprocessable("DOCTOR_NOT_FOUND", "The responsible doctor was not found");
        }
      }

      let created: { id: string; admissionNumber: string } | null = null;
      for (let attempt = 0; attempt < ADMISSION_ATTEMPTS; attempt += 1) {
        try {
          created = await tx.admission.create({
            data: {
              admissionNumber: generateAdmissionNumber(),
              patientId: dto.patientId,
              departmentId: dto.departmentId,
              roomId: room?.id ?? null,
              bedId: bed?.id ?? null,
              admissionType: type,
              diagnosis: clean(dto.diagnosis),
              notes: clean(dto.notes),
              admittingDoctorId: dto.admittingDoctorId ?? null,
              admittedById: actor.id,
              expectedDischargeDate,
            },
            select: { id: true, admissionNumber: true },
          });
          break;
        } catch (error) {
          if (isAdmissionNumberClash(error) && attempt < ADMISSION_ATTEMPTS - 1) continue;
          if (isAdmissionNumberClash(error)) {
            throw AppException.conflict(
              "ADMISSION_NUMBER_FAILED",
              "An admission number could not be made. Try again.",
            );
          }
          if (isActiveAdmissionClash(error)) {
            throw AppException.conflict(
              "PATIENT_ALREADY_ADMITTED",
              "This patient already has an active admission",
            );
          }
          throw error;
        }
      }
      if (!created) {
        throw AppException.conflict("ADMISSION_NUMBER_FAILED", "An admission number could not be made. Try again.");
      }

      await tx.admissionMovement.create({
        data: {
          admissionId: created.id,
          movementType: "ADMIT",
          toRoomId: room?.id ?? null,
          toBedId: bed?.id ?? null,
          performedById: actor.id,
          occurredAt: new Date(),
          notes: clean(dto.notes),
        },
      });

      if (room) await recalcRoom(tx, room.id);

      const after = await tx.admission.findUniqueOrThrow({
        where: { id: created.id },
        include: ADMISSION_DETAIL_INCLUDE,
      });

      await this.audit.record(
        {
          actor,
          action: "adt.admit",
          resourceType: "admissions",
          resourceId: created.id,
          after: serialiseAdmission(after),
          metadata: { admissionNumber: created.admissionNumber, bedId: bed?.id ?? null },
        },
        tx,
      );

      return serialiseAdmission(after);
    });
  }

  async transfer(actor: AuthenticatedUser, id: string, dto: TransferAdmissionDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await lockAdmission(tx, id);
      const admission = await tx.admission.findUnique({
        where: { id },
        select: {
          id: true,
          patientId: true,
          departmentId: true,
          roomId: true,
          bedId: true,
          status: true,
          admissionType: true,
          diagnosis: true,
        },
      });
      if (!admission) throw AppException.notFound("Admission");
      if (admission.status !== AdmissionStatus.ACTIVE) {
        throw AppException.conflict("ADMISSION_NOT_ACTIVE", "Only an active admission can be transferred");
      }
      if (admission.admissionType !== AdmissionType.INPATIENT) {
        throw AppException.unprocessable("NOT_INPATIENT", "Only inpatient stays have a bed to transfer");
      }
      if (admission.bedId === dto.newBedId) {
        throw AppException.unprocessable("SAME_BED", "The patient is already in this bed");
      }

      const target = await tx.bed.findFirst({
        where: { id: dto.newBedId, isActive: true },
        select: {
          id: true,
          roomId: true,
          status: true,
          room: { select: { id: true, departmentId: true, status: true, deletedAt: true, isActive: true } },
        },
      });
      if (!target) throw AppException.notFound("Bed");
      if (!target.room.isActive || target.room.deletedAt) {
        throw AppException.unprocessable("ROOM_INACTIVE", "The new room is not active");
      }
      if (target.room.status === RoomStatus.MAINTENANCE) {
        throw AppException.conflict("ROOM_MAINTENANCE", "The new room is under maintenance");
      }
      if (target.status !== BedStatus.AVAILABLE) {
        throw AppException.conflict("BED_NOT_AVAILABLE", "The new bed is not available");
      }

      const claimed = await tx.bed.updateMany({
        where: { id: target.id, status: BedStatus.AVAILABLE, isActive: true },
        data: { status: BedStatus.OCCUPIED },
      });
      if (claimed.count !== 1) {
        throw AppException.conflict("BED_NOT_AVAILABLE", "The new bed is not available");
      }

      if (admission.bedId) {
        await tx.bed.updateMany({
          where: { id: admission.bedId, status: BedStatus.OCCUPIED },
          data: { status: BedStatus.AVAILABLE },
        });
      }

      const before = await tx.admission.findUniqueOrThrow({
        where: { id },
        include: ADMISSION_DETAIL_INCLUDE,
      });

      await tx.admission.update({
        where: { id },
        data: {
          roomId: target.roomId,
          bedId: target.id,
          departmentId: target.room.departmentId,
        },
      });

      await tx.admissionMovement.create({
        data: {
          admissionId: id,
          movementType: "TRANSFER",
          fromRoomId: admission.roomId,
          fromBedId: admission.bedId,
          toRoomId: target.roomId,
          toBedId: target.id,
          performedById: actor.id,
          occurredAt: new Date(),
          reason: clean(dto.reason),
          notes: clean(dto.notes),
        },
      });

      if (admission.roomId) await recalcRoom(tx, admission.roomId);
      await recalcRoom(tx, target.roomId);

      const after = await tx.admission.findUniqueOrThrow({
        where: { id },
        include: ADMISSION_DETAIL_INCLUDE,
      });

      await this.audit.record(
        {
          actor,
          action: "adt.transfer",
          resourceType: "admissions",
          resourceId: id,
          before: serialiseAdmission(before),
          after: serialiseAdmission(after),
          metadata: {
            fromBedId: admission.bedId,
            toBedId: target.id,
            reason: clean(dto.reason) ?? null,
          },
        },
        tx,
      );

      return serialiseAdmission(after);
    });
  }

  async discharge(actor: AuthenticatedUser, id: string, dto: DischargeAdmissionDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await lockAdmission(tx, id);
      const admission = await tx.admission.findUnique({
        where: { id },
        select: { id: true, roomId: true, bedId: true, status: true, admissionDate: true },
      });
      if (!admission) throw AppException.notFound("Admission");
      if (admission.status !== AdmissionStatus.ACTIVE) {
        throw AppException.conflict("ADMISSION_NOT_ACTIVE", "Only an active admission can be discharged");
      }

      const before = await tx.admission.findUniqueOrThrow({
        where: { id },
        include: ADMISSION_DETAIL_INCLUDE,
      });
      const dischargedAt = new Date();

      const updated = await tx.admission.update({
        where: { id },
        data: {
          status: AdmissionStatus.DISCHARGED,
          actualDischargeDate: dischargedAt,
          dischargeSummary: clean(dto.dischargeSummary),
          dischargeNotes: clean(dto.dischargeNotes),
        },
        include: ADMISSION_DETAIL_INCLUDE,
      });

      if (admission.bedId) {
        await tx.bed.updateMany({
          where: { id: admission.bedId, status: BedStatus.OCCUPIED },
          data: { status: BedStatus.AVAILABLE },
        });
      }

      await tx.admissionMovement.create({
        data: {
          admissionId: id,
          movementType: "DISCHARGE",
          fromRoomId: admission.roomId,
          fromBedId: admission.bedId,
          performedById: actor.id,
          occurredAt: dischargedAt,
          notes: clean(dto.dischargeNotes),
        },
      });

      if (admission.roomId) await recalcRoom(tx, admission.roomId);

      await this.audit.record(
        {
          actor,
          action: "adt.discharge",
          resourceType: "admissions",
          resourceId: id,
          before: serialiseAdmission(before),
          after: serialiseAdmission(updated),
          metadata: { dischargedAt: dischargedAt.toISOString() },
        },
        tx,
      );

      return serialiseAdmission(updated);
    });
  }
}

/** Row lock stops two transfers/discharges on the same admission at once. */
async function lockAdmission(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM admissions WHERE id = ${id}::uuid FOR UPDATE`;
}

/**
 * Keeps room.occupied_beds/status in step with active inpatient admissions.
 * Beds are the source of truth; this mirror protects existing room screens.
 */
async function recalcRoom(tx: Prisma.TransactionClient, roomId: string): Promise<void> {
  const room = await tx.room.findUnique({
    where: { id: roomId },
    select: { capacity: true, status: true },
  });
  if (!room) return;

  const occupiedBeds = await tx.admission.count({
    where: { roomId, status: AdmissionStatus.ACTIVE, bedId: { not: null } },
  });

  const status =
    room.status === RoomStatus.MAINTENANCE
      ? RoomStatus.MAINTENANCE
      : occupiedBeds >= room.capacity
        ? RoomStatus.OCCUPIED
        : occupiedBeds > 0
          ? RoomStatus.RESERVED
          : RoomStatus.AVAILABLE;

  await tx.room.update({ where: { id: roomId }, data: { occupiedBeds, status } });
}

function generateAdmissionNumber(): string {
  const year = new Date().getUTCFullYear();
  const serial = randomInt(10_000, 100_000);
  return `ADM-${year}-${serial}`;
}

function clean(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normaliseRoomType(value: string): RoomType | null {
  const upper = value.trim().toUpperCase();
  return (Object.values(RoomType) as string[]).includes(upper) ? (upper as RoomType) : null;
}

function uniqueTarget(error: unknown): string {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return "";
  const target = error.meta?.target;
  if (Array.isArray(target)) return target.map(String).join(",");
  return typeof target === "string" ? target : "";
}

function isAdmissionNumberClash(error: unknown): boolean {
  return uniqueTarget(error).includes("admission_number");
}

/** Partial unique indexes report the index name in meta.target on PostgreSQL. */
function isActiveAdmissionClash(error: unknown): boolean {
  const target = uniqueTarget(error);
  return target.includes("active_patient") || target.includes("patient_id");
}

function serialiseAdmission<T extends Record<string, unknown>>(admission: T) {
  const result: Record<string, unknown> = { ...admission };
  if (admission.admissionDate instanceof Date) {
    result.admissionDate = admission.admissionDate.toISOString();
  }
  return result;
}
