import { AppointmentPriority, AppointmentStatus, AppointmentType, Prisma } from "@prisma/client";
import { AppointmentsService, TRANSITIONS } from "./appointments.service";
import { weekdayOfDate } from "./appointment-time";
import type { PrismaService } from "../../database/prisma.service";
import type { AuditService } from "../audit/audit.service";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";

const DATE = "2027-01-07";
const THURSDAY = weekdayOfDate(DATE);

function makeActor(roles: string[], permissions: string[], id?: string): AuthenticatedUser {
  return {
    id: id ?? "11111111-1111-4111-8111-111111111111",
    authUserId: "99999999-9999-4999-8999-999999999999",
    email: "reception@example.test",
    fullName: "Reception Test",
    departmentId: null,
    roleSlugs: roles,
    permissions: new Set(permissions),
    breakGlass: null,
  };
}

const reception = makeActor(
  ["receptionist"],
  [
    "appointments.view",
    "appointments.create",
    "appointments.update",
    "appointments.confirm",
    "appointments.cancel",
    "appointments.reschedule",
    "appointments.checkin",
  ],
);
const doctorActor = makeActor(
  ["doctor"],
  [
    "appointments.view",
    "appointments.create",
    "appointments.update",
    "appointments.confirm",
    "appointments.cancel",
    "appointments.reschedule",
    "appointments.checkin",
    "appointments.complete",
    "appointments.manage_schedule",
  ],
  "33333333-3333-4333-8333-333333333333",
);

const patientId = "22222222-2222-4222-8222-222222222222";
const doctorId = "33333333-3333-4333-8333-333333333333";
const departmentId = "44444444-4444-4444-8444-444444444444";
const appointmentId = "55555555-5555-4555-8555-555555555555";

function scheduleRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "66666666-6666-4666-8666-666666666666",
    doctorId,
    dayOfWeek: THURSDAY,
    startTime: "09:00",
    endTime: "17:00",
    slotMinutes: 30,
    isActive: true,
    breaks: [{ id: "b1", startTime: "13:00", endTime: "14:00", label: "Lunch" }],
    ...overrides,
  };
}

function appointmentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: appointmentId,
    patientId,
    doctorId,
    departmentId,
    appointmentType: AppointmentType.CHECKUP,
    scheduledDate: new Date("2027-01-06T19:00:00.000Z"),
    startTime: "09:00",
    endTime: "09:30",
    duration: 30,
    status: AppointmentStatus.PENDING_CONFIRMATION,
    priority: AppointmentPriority.ROUTINE,
    bookingSource: "RECEPTION",
    reason: "Checkup",
    notes: null,
    cancellationReason: null,
    checkedInAt: null,
    rescheduleCount: 0,
    createdById: reception.id,
    updatedById: reception.id,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    patient: {
      id: patientId,
      medicalRecordNumber: "GMT-2026-00001",
      firstName: "Test",
      lastName: "Patient",
      phone: "03000000000",
      email: null,
      gender: "MALE",
      dateOfBirth: new Date("1990-01-01"),
    },
    doctor: { id: doctorId, fullName: "Dr Test", staffNumber: "S-1" },
    department: { id: departmentId, code: "GEN", name: "General" },
    createdBy: { id: reception.id, fullName: "Reception Test" },
    updatedBy: null,
    logs: [],
    ...overrides,
  };
}

type MockTx = Record<string, any>;

function makeHarness() {
  const tx: MockTx = {
    patient: {
      findFirst: jest.fn().mockResolvedValue({
        id: patientId,
        status: "ACTIVE",
        firstName: "Test",
        lastName: "Patient",
      }),
      findUnique: jest.fn(),
    },
    user: {
      findFirst: jest.fn().mockResolvedValue({ id: doctorId, fullName: "Dr Test" }),
    },
    department: {
      findFirst: jest.fn().mockResolvedValue({ id: departmentId }),
    },
    doctorSchedule: {
      findMany: jest.fn().mockResolvedValue([scheduleRow()]),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockResolvedValue({ id: "new-schedule" }),
    },
    doctorTimeOff: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({
        id: "off-1",
        doctorId,
        date: new Date("2027-01-10T00:00:00.000Z"),
        startTime: null,
        endTime: null,
        reason: "Leave",
      }),
      findUnique: jest.fn(),
      delete: jest.fn().mockResolvedValue({}),
    },
    appointment: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      findUniqueOrThrow: jest.fn().mockResolvedValue(appointmentRow()),
      create: jest.fn().mockResolvedValue({ id: appointmentId }),
      update: jest.fn().mockResolvedValue(appointmentRow()),
      count: jest.fn().mockResolvedValue(0),
    },
    appointmentStatusLog: {
      create: jest.fn().mockResolvedValue({}),
    },
    auditLog: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ id: appointmentId }]),
    $executeRaw: jest.fn().mockResolvedValue(1),
  };

  const prisma = {
    withRlsContext: jest.fn(async (_userId: string, work: (client: MockTx) => Promise<unknown>) =>
      work(tx),
    ),
  } as unknown as PrismaService;
  const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  return { service: new AppointmentsService(prisma, audit), tx, audit, prisma };
}

const baseCreate = {
  patientId,
  doctorId,
  departmentId,
  scheduledDate: DATE,
  startTime: "09:00",
  reason: "Checkup",
};

describe("AppointmentsService — booking", () => {
  it("books inside the configured schedule as PENDING_CONFIRMATION with log, notification and audit under RLS", async () => {
    const { service, tx, audit, prisma } = makeHarness();

    await service.create(reception, baseCreate);

    expect(prisma.withRlsContext).toHaveBeenCalledWith(reception.id, expect.any(Function));
    // Advisory lock serialises concurrent bookings for the same doctor and day.
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.appointment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          doctorId,
          startTime: { lt: "09:30" },
          endTime: { gt: "09:00" },
        }),
      }),
    );
    expect(tx.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          scheduledDate: new Date("2027-01-06T19:00:00.000Z"),
          startTime: "09:00",
          endTime: "09:30",
          duration: 30,
          status: AppointmentStatus.PENDING_CONFIRMATION,
          bookingSource: "RECEPTION",
          createdById: reception.id,
        }),
      }),
    );
    expect(tx.appointmentStatusLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          appointmentId,
          status: AppointmentStatus.PENDING_CONFIRMATION,
        }),
      }),
    );
    // Doctor receives an in-app notification (raw INSERT, no RETURNING).
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "appointments.create", resourceId: appointmentId }),
      tx,
    );
  });

  it("rejects an unknown or inactive patient", async () => {
    const missing = makeHarness();
    missing.tx.patient.findFirst.mockResolvedValueOnce(null);
    await expect(missing.service.create(reception, baseCreate)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const inactive = makeHarness();
    inactive.tx.patient.findFirst.mockResolvedValueOnce({ id: patientId, status: "INACTIVE" });
    await expect(inactive.service.create(reception, baseCreate)).rejects.toMatchObject({
      code: "PATIENT_NOT_ACTIVE",
    });
    expect(inactive.tx.appointment.create).not.toHaveBeenCalled();
  });

  it("rejects an invalid doctor or department", async () => {
    const badDoctor = makeHarness();
    badDoctor.tx.user.findFirst.mockResolvedValueOnce(null);
    await expect(badDoctor.service.create(reception, baseCreate)).rejects.toMatchObject({
      code: "DOCTOR_NOT_FOUND",
    });

    const badDepartment = makeHarness();
    badDepartment.tx.department.findFirst.mockResolvedValueOnce(null);
    await expect(badDepartment.service.create(reception, baseCreate)).rejects.toMatchObject({
      code: "DEPARTMENT_NOT_ACTIVE",
    });
  });

  it("rejects an invalid calendar date", async () => {
    const { service } = makeHarness();
    await expect(
      service.create(reception, { ...baseCreate, scheduledDate: "2027-02-31" }),
    ).rejects.toMatchObject({ code: "DATE_INVALID" });
  });

  it("rejects a booking when the doctor has no schedule that day", async () => {
    const { service, tx } = makeHarness();
    tx.doctorSchedule.findMany.mockResolvedValueOnce([]);
    await expect(service.create(reception, baseCreate)).rejects.toMatchObject({
      code: "SCHEDULE_NOT_CONFIGURED",
    });
    expect(tx.appointment.create).not.toHaveBeenCalled();
  });

  it("rejects a booking during a break or time off", async () => {
    const duringBreak = makeHarness();
    await expect(
      duringBreak.service.create(reception, { ...baseCreate, startTime: "13:00", endTime: "13:30" }),
    ).rejects.toMatchObject({ code: "BREAK_CONFLICT" });

    const off = makeHarness();
    off.tx.doctorTimeOff.findMany.mockResolvedValueOnce([
      { id: "off", doctorId, date: new Date(`${DATE}T00:00:00.000Z`), startTime: null, endTime: null },
    ]);
    await expect(off.service.create(reception, baseCreate)).rejects.toMatchObject({
      code: "DOCTOR_TIME_OFF",
    });
  });

  it("rejects a booking that overlaps an existing active appointment", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.findFirst.mockResolvedValueOnce({ id: "clash" });
    await expect(
      service.create(reception, { ...baseCreate, startTime: "09:30", endTime: "10:00" }),
    ).rejects.toMatchObject({ code: "APPOINTMENT_CONFLICT" });
    expect(tx.appointment.create).not.toHaveBeenCalled();
  });

  it("maps a database unique conflict (concurrent booking) to APPOINTMENT_CONFLICT", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("duplicate", {
        code: "P2002",
        clientVersion: "6.16.2",
        meta: { target: ["active_doctor_time"] },
      }),
    );
    await expect(service.create(reception, baseCreate)).rejects.toMatchObject({
      code: "APPOINTMENT_CONFLICT",
    });
  });

  it("returns free slots from the configured schedule with breaks and bookings applied", async () => {
    const { service, tx } = makeHarness();
    tx.doctorSchedule.findMany.mockResolvedValueOnce([
      scheduleRow({ startTime: "09:00", endTime: "11:00" }),
    ]);
    tx.appointment.findMany.mockResolvedValueOnce([{ startTime: "10:30", endTime: "11:00" }]);

    const slots = await service.availableSlots(reception, doctorId, DATE);

    expect(slots).toEqual(["09:00-09:30", "09:30-10:00", "10:00-10:30"]);
  });

  it("returns no slots when no schedule is configured (never invents one)", async () => {
    const { service, tx } = makeHarness();
    tx.doctorSchedule.findMany.mockResolvedValueOnce([]);
    await expect(service.availableSlots(reception, doctorId, DATE)).resolves.toEqual([]);
  });
});

describe("AppointmentsService — workflow", () => {
  it("confirms a pending appointment with confirm permission", async () => {
    const { service, tx, audit } = makeHarness();
    tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.PENDING_CONFIRMATION }),
    );
    tx.appointment.update.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.CONFIRMED }),
    );

    await service.confirm(reception, appointmentId);

    expect(tx.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: AppointmentStatus.CONFIRMED }),
      }),
    );
    expect(AuditHas(audit, "appointments.confirm")).toBe(true);
  });

  it("refuses confirmation without appointments.confirm", async () => {
    const { service, tx } = makeHarness();
    const noConfirm = makeActor(["nurse"], ["appointments.view", "appointments.checkin"]);
    await expect(service.confirm(noConfirm, appointmentId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(tx.appointment.update).not.toHaveBeenCalled();
  });

  it("checks a confirmed patient in and rejects check-in before confirmation", async () => {
    const ok = makeHarness();
    ok.tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.CONFIRMED }),
    );
    ok.tx.appointment.update.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.CHECKED_IN, checkedInAt: new Date() }),
    );
    await ok.service.checkIn(reception, appointmentId);
    expect(ok.tx.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: AppointmentStatus.CHECKED_IN }),
      }),
    );
    expect(AuditHas(ok.audit, "appointments.check_in")).toBe(true);

    const early = makeHarness();
    early.tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.PENDING_CONFIRMATION }),
    );
    await expect(early.service.checkIn(reception, appointmentId)).rejects.toMatchObject({
      code: "STATUS_TRANSITION_INVALID",
    });
  });

  it("starts and completes a consultation", async () => {
    const start = makeHarness();
    start.tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.CHECKED_IN }),
    );
    start.tx.appointment.update.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.IN_PROGRESS }),
    );
    await start.service.start(doctorActor, appointmentId);
    expect(start.tx.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: AppointmentStatus.IN_PROGRESS }),
      }),
    );
    expect(AuditHas(start.audit, "appointments.start")).toBe(true);

    const complete = makeHarness();
    complete.tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.IN_PROGRESS }),
    );
    complete.tx.appointment.update.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.COMPLETED }),
    );
    await complete.service.complete(doctorActor, appointmentId);
    expect(complete.tx.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: AppointmentStatus.COMPLETED }),
      }),
    );
    expect(AuditHas(complete.audit, "appointments.complete")).toBe(true);
  });

  it("refuses completion without appointments.complete", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.IN_PROGRESS }),
    );
    await expect(service.complete(reception, appointmentId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("cancels with a stored reason and logs it", async () => {
    const { service, tx, audit } = makeHarness();
    tx.appointment.findFirst.mockResolvedValueOnce(appointmentRow());
    tx.appointment.update.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.CANCELLED, cancellationReason: "Patient called" }),
    );

    await service.cancel(reception, appointmentId, { reason: "Patient called" });

    const call = tx.appointment.update.mock.calls[0]?.[0];
    expect(call.data).toMatchObject({
      status: AppointmentStatus.CANCELLED,
      cancellationReason: "Patient called",
    });
    expect(tx.appointmentStatusLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: AppointmentStatus.CANCELLED,
          reason: "Patient called",
        }),
      }),
    );
    expect(AuditHas(audit, "appointments.cancel")).toBe(true);
  });

  it("marks no-show only from confirmed, checked-in or rescheduled", async () => {
    const ok = makeHarness();
    ok.tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.CONFIRMED }),
    );
    ok.tx.appointment.update.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.NO_SHOW }),
    );
    await ok.service.noShow(reception, appointmentId);
    expect(ok.tx.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: AppointmentStatus.NO_SHOW }) }),
    );

    const pending = makeHarness();
    pending.tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.PENDING_CONFIRMATION }),
    );
    await expect(pending.service.noShow(reception, appointmentId)).rejects.toMatchObject({
      code: "STATUS_TRANSITION_INVALID",
    });
  });

  it("rejects a move from a terminal status", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.COMPLETED }),
    );
    await expect(service.confirm(reception, appointmentId)).rejects.toMatchObject({
      code: "APPOINTMENT_CLOSED",
    });
    expect(tx.appointment.update).not.toHaveBeenCalled();
  });

  it("keeps terminal statuses terminal", () => {
    expect(TRANSITIONS.COMPLETED).toEqual([]);
    expect(TRANSITIONS.CANCELLED).toEqual([]);
    expect(TRANSITIONS.NO_SHOW).toEqual([]);
  });

  it("requires the target-status permission on the generic status endpoint", async () => {
    const { service, tx } = makeHarness();
    await expect(
      service.updateStatus(reception, appointmentId, { status: AppointmentStatus.COMPLETED }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(tx.appointment.update).not.toHaveBeenCalled();
  });
});

describe("AppointmentsService — rescheduling", () => {
  it("moves an appointment, validates the new slot, increments the count, logs, notifies and audits", async () => {
    const { service, tx, audit } = makeHarness();
    tx.appointment.findFirst
      .mockResolvedValueOnce(appointmentRow({ status: AppointmentStatus.CONFIRMED })) // locked row
      .mockResolvedValueOnce(null); // conflict probe
    tx.appointment.update.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.RESCHEDULED, rescheduleCount: 1 }),
    );

    await service.reschedule(reception, appointmentId, {
      scheduledDate: "2027-01-14",
      startTime: "10:00",
      reason: "Doctor unavailable",
    });

    expect(tx.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: AppointmentStatus.RESCHEDULED,
          startTime: "10:00",
          endTime: "10:30",
          rescheduleCount: { increment: 1 },
          updatedById: reception.id,
        }),
      }),
    );
    expect(tx.appointmentStatusLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: AppointmentStatus.RESCHEDULED,
          reason: "Doctor unavailable",
        }),
      }),
    );
    expect(AuditHas(audit, "appointments.reschedule")).toBe(true);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2); // advisory lock + notification
  });

  it("rejects rescheduling into a conflicting slot", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.findFirst
      .mockResolvedValueOnce(appointmentRow({ status: AppointmentStatus.CONFIRMED }))
      .mockResolvedValueOnce({ id: "clash" });

    await expect(
      service.reschedule(reception, appointmentId, {
        scheduledDate: "2027-01-14",
        startTime: "10:00",
      }),
    ).rejects.toMatchObject({ code: "APPOINTMENT_CONFLICT" });
    expect(tx.appointment.update).not.toHaveBeenCalled();
  });

  it("rejects rescheduling into a time outside the doctor's schedule", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.CONFIRMED }),
    );
    await expect(
      service.reschedule(reception, appointmentId, {
        scheduledDate: "2027-01-14",
        startTime: "20:00",
      }),
    ).rejects.toMatchObject({ code: "OUTSIDE_SCHEDULE" });
  });

  it("rejects rescheduling a checked-in appointment", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ status: AppointmentStatus.CHECKED_IN }),
    );
    await expect(
      service.reschedule(reception, appointmentId, { scheduledDate: "2027-01-14", startTime: "10:00" }),
    ).rejects.toMatchObject({ code: "APPOINTMENT_NOT_RESCHEDULABLE" });
  });

  it("blocks slot changes through PATCH without appointments.reschedule", async () => {
    const { service, tx } = makeHarness();
    const noReschedule = makeActor(["nurse"], ["appointments.view", "appointments.update"]);
    tx.appointment.findFirst.mockResolvedValueOnce(appointmentRow());
    await expect(
      service.update(noReschedule, appointmentId, { scheduledDate: "2027-01-14" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("AppointmentsService — doctor queue and schedules", () => {
  it("limits a doctor-only user to their own appointments", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.findMany.mockResolvedValueOnce([]);
    tx.appointment.count.mockResolvedValueOnce(0);

    const result = await service.list(doctorActor, { page: 1, pageSize: 25 });

    expect(tx.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ doctorId: doctorActor.id }),
      }),
    );
    expect(result.total).toBe(0);

    const foreign = await service.list(doctorActor, {
      doctorId: "77777777-7777-4777-8777-777777777777",
      page: 1,
      pageSize: 25,
    });
    expect(foreign.items).toEqual([]);
  });

  it("hides another doctor's appointment from a doctor-only user", async () => {
    const { service, tx } = makeHarness();
    tx.appointment.findFirst.mockResolvedValueOnce(
      appointmentRow({ doctorId: "77777777-7777-4777-8777-777777777777" }),
    );
    await expect(service.get(doctorActor, appointmentId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("validates a weekly schedule (overlap and break outside block are rejected)", async () => {
    const { service } = makeHarness();
    await expect(
      service.setSchedules(doctorActor, doctorActor.id, {
        blocks: [
          { dayOfWeek: 1, startTime: "09:00", endTime: "12:00", slotMinutes: 30 },
          { dayOfWeek: 1, startTime: "11:00", endTime: "14:00", slotMinutes: 30 },
        ],
      }),
    ).rejects.toMatchObject({ code: "SCHEDULE_OVERLAP" });

    await expect(
      service.setSchedules(doctorActor, doctorActor.id, {
        blocks: [
          {
            dayOfWeek: 1,
            startTime: "09:00",
            endTime: "12:00",
            slotMinutes: 30,
            breaks: [{ startTime: "11:30", endTime: "13:00" }],
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "BREAK_OUTSIDE_BLOCK" });
  });

  it("saves a valid schedule and audits it", async () => {
    const { service, tx, audit } = makeHarness();
    tx.doctorSchedule.findMany
      .mockResolvedValueOnce([]) // before
      .mockResolvedValueOnce([scheduleRow()]); // after

    const result = await service.setSchedules(doctorActor, doctorActor.id, {
      blocks: [
        {
          dayOfWeek: THURSDAY,
          startTime: "09:00",
          endTime: "17:00",
          slotMinutes: 30,
          breaks: [{ startTime: "13:00", endTime: "14:00", label: "Lunch" }],
        },
      ],
    });

    expect(tx.doctorSchedule.deleteMany).toHaveBeenCalledWith({ where: { doctorId: doctorActor.id } });
    expect(tx.doctorSchedule.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          doctorId: doctorActor.id,
          dayOfWeek: THURSDAY,
          slotMinutes: 30,
        }),
      }),
    );
    expect(result.schedules).toHaveLength(1);
    expect(AuditHas(audit, "appointments.schedule.update")).toBe(true);
  });

  it("stops a doctor from changing another doctor's schedule", async () => {
    const { service } = makeHarness();
    await expect(
      service.setSchedules(doctorActor, "77777777-7777-4777-8777-777777777777", { blocks: [] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("adds time off, rejects past dates and missing time pairs", async () => {
    const { service, tx, audit } = makeHarness();
    const result = await service.addTimeOff(doctorActor, doctorActor.id, {
      date: "2027-01-10",
      reason: "Conference",
    });
    expect(result.date).toBe("2027-01-10");
    expect(AuditHas(audit, "appointments.time_off.create")).toBe(true);

    await expect(
      service.addTimeOff(doctorActor, doctorActor.id, { date: "2020-01-01" }),
    ).rejects.toMatchObject({ code: "DATE_IN_PAST" });

    await expect(
      service.addTimeOff(doctorActor, doctorActor.id, { date: "2027-01-10", startTime: "09:00" }),
    ).rejects.toMatchObject({ code: "TIME_RANGE_INVALID" });
    expect(tx.doctorTimeOff.create).toHaveBeenCalledTimes(1);
  });
});

function AuditHas(audit: AuditService, action: string): boolean {
  return (audit.record as jest.Mock).mock.calls.some(
    (call) => (call[0] as { action?: string } | undefined)?.action === action,
  );
}
