import { AdmissionStatus, AdmissionType, BedStatus, RoomStatus } from "@prisma/client";
import { AdtService } from "./adt.service";
import type { PrismaService } from "../../database/prisma.service";
import type { AuditService } from "../audit/audit.service";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";

const actor = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "doctor@example.test",
  fullName: "Dr Test",
  roleSlugs: ["doctor"],
  permissions: ["adt.view", "adt.admit", "adt.transfer", "adt.discharge"],
} as unknown as AuthenticatedUser;

const patientId = "22222222-2222-4222-8222-222222222222";
const departmentId = "33333333-3333-4333-8333-333333333333";
const roomId = "44444444-4444-4444-8444-444444444444";
const bedId = "55555555-5555-4555-8555-555555555555";
const newBedId = "66666666-6666-4666-8666-666666666666";
const newRoomId = "77777777-7777-4777-8777-777777777777";
const admissionId = "88888888-8888-4888-8888-888888888888";

function admissionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: admissionId,
    admissionNumber: "ADM-2026-12345",
    patientId,
    departmentId,
    roomId,
    bedId,
    admissionType: AdmissionType.INPATIENT,
    status: AdmissionStatus.ACTIVE,
    diagnosis: "Observation",
    notes: null,
    admittingDoctorId: null,
    admittedById: actor.id,
    admissionDate: new Date("2026-12-29T10:00:00.000Z"),
    expectedDischargeDate: null,
    actualDischargeDate: null,
    dischargeSummary: null,
    dischargeNotes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    patient: {
      id: patientId,
      medicalRecordNumber: "GMT-2026-00001",
      firstName: "Test",
      lastName: "Patient",
      phone: "03000000000",
      gender: "MALE",
      dateOfBirth: new Date("1990-01-01"),
    },
    department: { id: departmentId, code: "GEN", name: "General" },
    room: { id: roomId, code: "R1", name: "Room 1", type: "WARD", floor: "1" },
    bed: { id: bedId, bedCode: "B1", status: BedStatus.OCCUPIED },
    admittingDoctor: null,
    admittedBy: { id: actor.id, fullName: "Dr Test" },
    movements: [],
    ...overrides,
  };
}

type MockTx = Record<string, any>;

function makeHarness() {
  const tx: MockTx = {
    patient: {
      findFirst: jest.fn().mockResolvedValue({ id: patientId, status: "ACTIVE" }),
    },
    department: {
      findFirst: jest.fn().mockResolvedValue({ id: departmentId }),
    },
    room: {
      findFirst: jest.fn().mockResolvedValue({
        id: roomId,
        departmentId,
        capacity: 2,
        status: RoomStatus.AVAILABLE,
      }),
      findUnique: jest.fn().mockResolvedValue({ capacity: 2, status: RoomStatus.AVAILABLE }),
      update: jest.fn().mockResolvedValue({}),
    },
    bed: {
      findFirst: jest.fn().mockResolvedValue({
        id: newBedId,
        roomId: newRoomId,
        status: BedStatus.AVAILABLE,
        room: { id: newRoomId, departmentId, status: RoomStatus.AVAILABLE, deletedAt: null, isActive: true },
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    admission: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(admissionRow()),
      findUniqueOrThrow: jest.fn().mockResolvedValue(admissionRow()),
      create: jest.fn().mockResolvedValue({ id: admissionId, admissionNumber: "ADM-2026-12345" }),
      update: jest.fn().mockResolvedValue(admissionRow()),
      count: jest.fn().mockResolvedValue(1),
    },
    admissionMovement: {
      create: jest.fn().mockResolvedValue({}),
    },
    user: {
      findFirst: jest.fn().mockResolvedValue({ id: actor.id }),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ id: admissionId }]),
  };

  const prisma = {
    withRlsContext: jest.fn(async (_userId: string, work: (client: MockTx) => Promise<unknown>) =>
      work(tx),
    ),
  } as unknown as PrismaService;
  const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  return { service: new AdtService(prisma, audit), tx, audit };
}

describe("AdtService", () => {
  it("admits a patient into an available bed and writes a timeline entry", async () => {
    const { service, tx, audit } = makeHarness();
    tx.bed.findFirst.mockResolvedValueOnce({ id: bedId, roomId, status: BedStatus.AVAILABLE, isActive: true });

    await service.admit(actor, {
      patientId,
      departmentId,
      roomId,
      bedId,
      diagnosis: "Observation",
    });

    expect(tx.bed.updateMany).toHaveBeenCalledWith({
      where: { id: bedId, status: BedStatus.AVAILABLE, isActive: true },
      data: { status: BedStatus.OCCUPIED },
    });
    expect(tx.admission.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          patientId,
          bedId,
          admissionType: AdmissionType.INPATIENT,
          admittedById: actor.id,
          admissionNumber: expect.stringMatching(/^ADM-\d{4}-\d{5}$/),
        }),
      }),
    );
    expect(tx.admissionMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          admissionId,
          movementType: "ADMIT",
          toBedId: bedId,
          performedById: actor.id,
        }),
      }),
    );
    expect(tx.room.update).toHaveBeenCalledWith({
      where: { id: roomId },
      data: { occupiedBeds: 1, status: RoomStatus.RESERVED },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "adt.admit", resourceId: admissionId }),
      tx,
    );
  });

  it("rejects admission when the bed is taken by a concurrent request", async () => {
    const { service, tx } = makeHarness();
    tx.bed.findFirst.mockResolvedValueOnce({ id: bedId, roomId, status: BedStatus.AVAILABLE, isActive: true });
    tx.bed.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.admit(actor, { patientId, departmentId, roomId, bedId }),
    ).rejects.toMatchObject({ code: "BED_NOT_AVAILABLE" });
    expect(tx.admission.create).not.toHaveBeenCalled();
  });

  it("rejects a second active admission for the same patient", async () => {
    const { service, tx } = makeHarness();
    tx.bed.findFirst.mockResolvedValueOnce({ id: bedId, roomId, status: BedStatus.AVAILABLE, isActive: true });
    tx.admission.findFirst.mockResolvedValueOnce({ id: admissionId, admissionNumber: "ADM-2026-12345" });

    await expect(
      service.admit(actor, { patientId, departmentId, roomId, bedId }),
    ).rejects.toMatchObject({ code: "PATIENT_ALREADY_ADMITTED" });
    expect(tx.bed.updateMany).not.toHaveBeenCalled();
  });

  it("requires both room and bed for an inpatient admission", async () => {
    const { service, tx } = makeHarness();

    await expect(
      service.admit(actor, { patientId, departmentId, roomId }),
    ).rejects.toMatchObject({ code: "BED_REQUIRED" });
    expect(tx.admission.create).not.toHaveBeenCalled();
  });

  it("transfers to a free bed and frees the old bed in one transaction", async () => {
    const { service, tx, audit } = makeHarness();
    tx.admission.findUnique
      .mockResolvedValueOnce({
        id: admissionId,
        patientId,
        departmentId,
        roomId,
        bedId,
        status: AdmissionStatus.ACTIVE,
        admissionType: AdmissionType.INPATIENT,
        diagnosis: "Observation",
      })
      .mockResolvedValue(admissionRow({ bedId: newBedId, roomId: newRoomId }));
    tx.admission.update.mockResolvedValue(admissionRow({ bedId: newBedId, roomId: newRoomId }));
    tx.admission.count.mockResolvedValue(0);
    tx.bed.findFirst.mockResolvedValueOnce({
      id: newBedId,
      roomId: newRoomId,
      status: BedStatus.AVAILABLE,
      room: { id: newRoomId, departmentId, status: RoomStatus.AVAILABLE, deletedAt: null, isActive: true },
    });

    await service.transfer(actor, admissionId, { newBedId, reason: "Needs monitored bed" });

    expect(tx.bed.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: newBedId, status: BedStatus.AVAILABLE, isActive: true },
      data: { status: BedStatus.OCCUPIED },
    });
    expect(tx.bed.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: bedId, status: BedStatus.OCCUPIED },
      data: { status: BedStatus.AVAILABLE },
    });
    expect(tx.admissionMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: "TRANSFER",
          fromBedId: bedId,
          toBedId: newBedId,
          performedById: actor.id,
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "adt.transfer", resourceId: admissionId }),
      tx,
    );
  });

  it("discharges an active admission, frees the bed and stores the summary", async () => {
    const { service, tx, audit } = makeHarness();
    tx.admission.findUnique.mockResolvedValueOnce({
      id: admissionId,
      roomId,
      bedId,
      status: AdmissionStatus.ACTIVE,
      admissionDate: new Date("2026-12-29T10:00:00.000Z"),
    });
    tx.admission.update.mockResolvedValue(
      admissionRow({ status: AdmissionStatus.DISCHARGED, actualDischargeDate: new Date() }),
    );
    tx.admission.count.mockResolvedValue(0);

    await service.discharge(actor, admissionId, {
      dischargeSummary: "Stable on discharge",
      dischargeNotes: "Follow up in one week",
    });

    expect(tx.admission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: admissionId },
        data: expect.objectContaining({
          status: AdmissionStatus.DISCHARGED,
          dischargeSummary: "Stable on discharge",
          dischargeNotes: "Follow up in one week",
        }),
      }),
    );
    expect(tx.bed.updateMany).toHaveBeenCalledWith({
      where: { id: bedId, status: BedStatus.OCCUPIED },
      data: { status: BedStatus.AVAILABLE },
    });
    expect(tx.admissionMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ movementType: "DISCHARGE" }) }),
    );
    expect(tx.room.update).toHaveBeenCalledWith({
      where: { id: roomId },
      data: { occupiedBeds: 0, status: RoomStatus.AVAILABLE },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "adt.discharge", resourceId: admissionId }),
      tx,
    );
  });
});
