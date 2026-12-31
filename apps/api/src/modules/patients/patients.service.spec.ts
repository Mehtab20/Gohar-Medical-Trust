import { Prisma, type PatientStatus } from "@prisma/client";
import { PatientsService } from "./patients.service";
import type { PrismaService } from "../../database/prisma.service";
import type { AuditService } from "../audit/audit.service";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";

const actor = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  authUserId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  email: "doctor@example.com",
  fullName: "Dr Test",
  departmentId: null,
  roleSlugs: ["doctor"],
  permissions: new Set<string>(),
  breakGlass: null,
} as unknown as AuthenticatedUser;

const mrnClash = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "6.16.2",
    meta: { target: ["medical_record_number"] },
  });

const phoneClash = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "6.16.2",
    meta: { target: ["legacy_convex_id"] },
  });

function makeService(patient: Record<string, unknown>) {
  const tx = {
    patient: {
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };
  const prisma = {
    withRlsContext: jest.fn(async (_userId: string, work: (client: unknown) => unknown) =>
      work(tx),
    ),
  } as unknown as PrismaService;
  const audit = { record: jest.fn(async () => undefined) } as unknown as AuditService;
  Object.assign(tx.patient, patient);
  return { service: new PatientsService(prisma, audit), tx, prisma, audit };
}

const patientRow = {
  id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
  medicalRecordNumber: "GMT-2026-12345",
  firstName: "Ayesha",
  lastName: "Khan",
  status: "ACTIVE",
};

const createDto = {
  firstName: " Ayesha ",
  lastName: "Khan",
  dateOfBirth: "1992-04-11",
  gender: "FEMALE" as const,
  phone: "03001234567",
};

describe("PatientsService", () => {
  it("makes a new MRN and writes one audit row", async () => {
    const { service, tx, audit } = makeService({
      create: jest.fn(async ({ data }: { data: { medicalRecordNumber: string } }) => ({
        ...patientRow,
        medicalRecordNumber: data.medicalRecordNumber,
      })),
    });

    const created = await service.create(actor, createDto);

    expect(created.medicalRecordNumber).toMatch(/^GMT-\d{4}-\d{5}$/);
    expect(audit.record).toHaveBeenCalledTimes(1);
    const entry = (audit.record as jest.Mock).mock.calls[0][0];
    expect(entry).toMatchObject({ action: "patients.create", resourceType: "patients" });
    const data = (tx.patient.create as jest.Mock).mock.calls[0][0].data;
    expect(data.firstName).toBe("Ayesha");
    expect(data.dateOfBirth).toEqual(new Date("1992-04-11T00:00:00.000Z"));
    expect(data.status).toBe("ACTIVE");
  });

  it("takes a new MRN when the first one is already used", async () => {
    const create = jest
      .fn()
      .mockRejectedValueOnce(mrnClash())
      .mockResolvedValueOnce(patientRow);
    const { service } = makeService({ create });

    await expect(service.create(actor, createDto)).resolves.toMatchObject({
      medicalRecordNumber: "GMT-2026-12345",
    });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("stops after six clashes with a clear conflict", async () => {
    const create = jest.fn().mockRejectedValue(mrnClash());
    const { service } = makeService({ create });

    await expect(service.create(actor, createDto)).rejects.toMatchObject({
      code: "MRN_GENERATION_FAILED",
    });
    expect(create).toHaveBeenCalledTimes(6);
  });

  it("reports a different unique clash without a retry", async () => {
    const create = jest.fn().mockRejectedValue(phoneClash());
    const { service } = makeService({ create });

    await expect(service.create(actor, createDto)).rejects.toMatchObject({ code: "P2002" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("hides archived patients from the list and the search", async () => {
    const { service, tx } = makeService({
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
    });

    await service.list(actor, { search: "ayesha", page: 1, pageSize: 25 });

    const where = (tx.patient.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.deletedAt).toBeNull();
    expect(where.OR).toHaveLength(4);
    expect((tx.patient.findMany as jest.Mock).mock.calls[0][0].skip).toBe(0);
  });

  it("archives a patient as inactive instead of deleting the row", async () => {
    const { service, tx, audit } = makeService({
      findFirst: jest.fn(async () => patientRow),
      update: jest.fn(async ({ data }: { data: { status: PatientStatus } }) => ({
        ...patientRow,
        status: data.status,
      })),
    });

    await service.archive(actor, patientRow.id);

    const update = (tx.patient.update as jest.Mock).mock.calls[0][0];
    expect(update.data.status).toBe("INACTIVE");
    expect(update.data.deletedAt).toBeInstanceOf(Date);
    expect((audit.record as jest.Mock).mock.calls[0][0].action).toBe("patients.archive");
  });

  it("rejects an update of a patient that is not there", async () => {
    const { service } = makeService({ findFirst: jest.fn(async () => null) });

    await expect(service.update(actor, patientRow.id, { firstName: "Sara" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
