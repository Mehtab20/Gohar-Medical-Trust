import { Injectable } from "@nestjs/common";
import { Prisma, type PatientStatus } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "../audit/audit.service";
import type { CreatePatientDto, UpdatePatientDto } from "./dto/patient.dto";
import { generateMrn } from "./patient-mrn";

/** Columns that are safe to return and to audit. */
const PATIENT_SELECT = {
  id: true,
  medicalRecordNumber: true,
  firstName: true,
  lastName: true,
  dateOfBirth: true,
  gender: true,
  bloodGroup: true,
  phone: true,
  email: true,
  addressStreet: true,
  addressCity: true,
  addressState: true,
  addressZipCode: true,
  addressCountry: true,
  emergencyName: true,
  emergencyRelationship: true,
  emergencyPhone: true,
  insuranceProvider: true,
  insurancePolicyNumber: true,
  allergies: true,
  chronicConditions: true,
  notes: true,
  registrationDate: true,
  status: true,
  legacyConvexId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PatientSelect;

const MRN_ATTEMPTS = 6;

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    actor: AuthenticatedUser,
    input: { search?: string; status?: PatientStatus; page: number; pageSize: number },
  ) {
    const where: Prisma.PatientWhereInput = {
      deletedAt: null,
      ...(input.status ? { status: input.status } : {}),
      ...(input.search
        ? {
            OR: [
              { medicalRecordNumber: { contains: input.search, mode: "insensitive" } },
              { firstName: { contains: input.search, mode: "insensitive" } },
              { lastName: { contains: input.search, mode: "insensitive" } },
              { phone: { contains: input.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [items, total] = await Promise.all([
        tx.patient.findMany({
          where,
          orderBy: { registrationDate: "desc" },
          skip: (input.page - 1) * input.pageSize,
          take: input.pageSize,
          select: PATIENT_SELECT,
        }),
        tx.patient.count({ where }),
      ]);
      return { items, total, page: input.page, pageSize: input.pageSize };
    });
  }

  async findOne(actor: AuthenticatedUser, id: string) {
    const patient = await this.prisma.withRlsContext(actor.id, (tx) =>
      tx.patient.findFirst({ where: { id, deletedAt: null }, select: PATIENT_SELECT }),
    );
    if (!patient) throw AppException.notFound("Patient");
    return patient;
  }

  async create(actor: AuthenticatedUser, dto: CreatePatientDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const data = this.toData(dto);

      for (let attempt = 0; attempt < MRN_ATTEMPTS; attempt += 1) {
        try {
          // `toData` has already checked the required columns on create.
          const createData = {
            ...data,
            medicalRecordNumber: generateMrn(),
          } as Prisma.PatientUncheckedCreateInput;
          const created = await tx.patient.create({
            data: createData,
            select: PATIENT_SELECT,
          });

          await this.audit.record(
            {
              actor,
              action: "patients.create",
              resourceType: "patients",
              resourceId: created.id,
              after: created,
            },
            tx,
          );

          return created;
        } catch (error) {
          if (isMrnClash(error) && attempt < MRN_ATTEMPTS - 1) continue;
          if (isMrnClash(error)) {
            throw AppException.conflict(
              "MRN_GENERATION_FAILED",
              "A new medical record number could not be made. Try again.",
            );
          }
          throw error;
        }
      }

      throw AppException.conflict(
        "MRN_GENERATION_FAILED",
        "A new medical record number could not be made. Try again.",
      );
    });
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdatePatientDto) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.patient.findFirst({
        where: { id, deletedAt: null },
        select: PATIENT_SELECT,
      });
      if (!before) throw AppException.notFound("Patient");

      const after = await tx.patient.update({
        where: { id },
        data: this.toData(dto, true),
        select: PATIENT_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "patients.update",
          resourceType: "patients",
          resourceId: id,
          before,
          after,
        },
        tx,
      );

      return after;
    });
  }

  async setStatus(actor: AuthenticatedUser, id: string, status: PatientStatus) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.patient.findFirst({
        where: { id, deletedAt: null },
        select: PATIENT_SELECT,
      });
      if (!before) throw AppException.notFound("Patient");

      const after = await tx.patient.update({
        where: { id },
        data: { status },
        select: PATIENT_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "patients.status",
          resourceType: "patients",
          resourceId: id,
          before,
          after,
        },
        tx,
      );

      return after;
    });
  }

  /** Soft delete. The record stays for clinical and legal history. */
  async archive(actor: AuthenticatedUser, id: string): Promise<void> {
    await this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.patient.findFirst({
        where: { id, deletedAt: null },
        select: PATIENT_SELECT,
      });
      if (!before) throw AppException.notFound("Patient");

      const after = await tx.patient.update({
        where: { id },
        data: { deletedAt: new Date(), status: "INACTIVE" },
        select: PATIENT_SELECT,
      });

      await this.audit.record(
        {
          actor,
          action: "patients.archive",
          resourceType: "patients",
          resourceId: id,
          before,
          after,
        },
        tx,
      );
    });
  }

  /**
   * Maps the form to columns. On update only the sent fields change, so a form
   * that leaves a field out cannot erase it.
   */
  private toData(
    dto: CreatePatientDto | UpdatePatientDto,
    partial = false,
  ): Prisma.PatientUncheckedUpdateInput {
    const data: Prisma.PatientUncheckedUpdateInput = {};

    if (dto.firstName !== undefined) data.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) data.lastName = dto.lastName.trim();
    if (dto.dateOfBirth !== undefined) data.dateOfBirth = new Date(`${dto.dateOfBirth}T00:00:00.000Z`);
    if (dto.gender !== undefined) data.gender = dto.gender;
    if (dto.bloodGroup !== undefined) data.bloodGroup = dto.bloodGroup;
    if (dto.phone !== undefined) data.phone = dto.phone.trim();
    if (dto.email !== undefined) data.email = dto.email.trim().toLowerCase() || null;
    if (dto.address !== undefined) {
      data.addressStreet = dto.address?.street ?? null;
      data.addressCity = dto.address?.city ?? null;
      data.addressState = dto.address?.state ?? null;
      data.addressZipCode = dto.address?.zipCode ?? null;
      data.addressCountry = dto.address?.country ?? null;
    }
    if (dto.emergencyContact !== undefined) {
      data.emergencyName = dto.emergencyContact?.name ?? null;
      data.emergencyRelationship = dto.emergencyContact?.relationship ?? null;
      data.emergencyPhone = dto.emergencyContact?.phone ?? null;
    }
    if (dto.insuranceProvider !== undefined) data.insuranceProvider = dto.insuranceProvider;
    if (dto.insurancePolicyNumber !== undefined) data.insurancePolicyNumber = dto.insurancePolicyNumber;
    if (dto.allergies !== undefined) data.allergies = dto.allergies;
    if (dto.chronicConditions !== undefined) data.chronicConditions = dto.chronicConditions;
    if (dto.notes !== undefined) data.notes = dto.notes;

    if (!partial) {
      if (data.firstName === undefined || data.lastName === undefined || data.phone === undefined) {
        throw AppException.unprocessable("PATIENT_INCOMPLETE", "Name, date of birth and phone are required");
      }
      data.status = "ACTIVE";
      data.registrationDate = new Date();
    }

    return data;
  }
}

/** Prisma reports a unique clash as P2002 on the MRN column. */
function isMrnClash(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code !== "P2002") return false;
  const target = error.meta?.target;
  return Array.isArray(target) ? target.includes("medical_record_number") : true;
}
