import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import {
  AppointmentPriority,
  AppointmentSource,
  AppointmentStatus,
  AppointmentType,
  Prisma,
} from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "../audit/audit.service";
import {
  addDays,
  computeAvailableSlots,
  hospitalTimezone,
  isDateString,
  isTimeString,
  localDateString,
  minutesToTime,
  timeToMinutes,
  validateAgainstSchedule,
  weekdayOfDate,
  zonedDayBounds,
  type ScheduleBlock,
  type TimeOffWindow,
} from "./appointment-time";
import type {
  CancelAppointmentDto,
  CreateAppointmentDto,
  CreateTimeOffDto,
  RescheduleAppointmentDto,
  SetDoctorScheduleDto,
  UpdateAppointmentDto,
  UpdateAppointmentStatusDto,
} from "./dto/appointment.dto";

/** Statuses that still hold a doctor's time slot. */
export const ACTIVE_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.REQUESTED,
  AppointmentStatus.PENDING_CONFIRMATION,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
  AppointmentStatus.IN_PROGRESS,
  AppointmentStatus.RESCHEDULED,
];

export const TERMINAL_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.COMPLETED,
  AppointmentStatus.CANCELLED,
  AppointmentStatus.NO_SHOW,
];

export const PENDING_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.REQUESTED,
  AppointmentStatus.PENDING_CONFIRMATION,
];

/** Legal status moves. Terminal states have no outgoing moves. */
export const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  REQUESTED: [
    AppointmentStatus.PENDING_CONFIRMATION,
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.RESCHEDULED,
  ],
  PENDING_CONFIRMATION: [
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.RESCHEDULED,
  ],
  CONFIRMED: [
    AppointmentStatus.CHECKED_IN,
    AppointmentStatus.IN_PROGRESS,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
    AppointmentStatus.RESCHEDULED,
  ],
  CHECKED_IN: [
    AppointmentStatus.IN_PROGRESS,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
  ],
  IN_PROGRESS: [AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
  RESCHEDULED: [
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.CHECKED_IN,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
  ],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

/** Permission needed to move an appointment into a given status. */
export const PERMISSION_BY_STATUS: Partial<Record<AppointmentStatus, string>> = {
  CONFIRMED: "appointments.confirm",
  CANCELLED: "appointments.cancel",
  RESCHEDULED: "appointments.reschedule",
  CHECKED_IN: "appointments.checkin",
  COMPLETED: "appointments.complete",
};

/** Roles that see every appointment instead of only their own queue. */
const BROAD_APPOINTMENT_ROLES = new Set([
  "super_admin",
  "admin",
  "receptionist",
  "nurse",
  "ward_warden",
  "billing_staff",
]);

const APPOINTMENT_INCLUDE = {
  patient: {
    select: {
      id: true,
      medicalRecordNumber: true,
      firstName: true,
      lastName: true,
      phone: true,
      email: true,
      gender: true,
      dateOfBirth: true,
    },
  },
  doctor: { select: { id: true, fullName: true, staffNumber: true } },
  department: { select: { id: true, code: true, name: true } },
  createdBy: { select: { id: true, fullName: true } },
} satisfies Prisma.AppointmentInclude;

const APPOINTMENT_DETAIL_INCLUDE = {
  ...APPOINTMENT_INCLUDE,
  updatedBy: { select: { id: true, fullName: true } },
  logs: {
    orderBy: { createdAt: "asc" },
    include: { changedBy: { select: { id: true, fullName: true } } },
  },
} satisfies Prisma.AppointmentInclude;

interface ScheduleContext {
  schedules: Array<
    ScheduleBlock & {
      startTime: string;
      endTime: string;
      slotMinutes: number;
    }
  >;
  timeOff: TimeOffWindow[];
  booked: Array<{ startTime: string; endTime: string }>;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Reads ────────────────────────────────────────────────────────────────

  async list(
    actor: AuthenticatedUser,
    input: {
      date?: string;
      from?: string;
      to?: string;
      doctorId?: string;
      patientId?: string;
      departmentId?: string;
      status?: AppointmentStatus;
      search?: string;
      page: number;
      pageSize: number;
    },
  ) {
    const where: Prisma.AppointmentWhereInput = {
      deletedAt: null,
      ...(input.patientId ? { patientId: input.patientId } : {}),
      ...(input.departmentId ? { departmentId: input.departmentId } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...dateRangeWhere(input),
      ...(input.search
        ? {
            OR: [
              { patient: { firstName: { contains: input.search, mode: "insensitive" } } },
              { patient: { lastName: { contains: input.search, mode: "insensitive" } } },
              { patient: { medicalRecordNumber: { contains: input.search, mode: "insensitive" } } },
              { patient: { phone: { contains: input.search, mode: "insensitive" } } },
              { doctor: { fullName: { contains: input.search, mode: "insensitive" } } },
              { reason: { contains: input.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const scoped = isDoctorScoped(actor);
    if (scoped) {
      if (input.doctorId && input.doctorId !== actor.id) {
        return { items: [], total: 0, page: input.page, pageSize: input.pageSize };
      }
      where.doctorId = actor.id;
    } else if (input.doctorId) {
      where.doctorId = input.doctorId;
    }

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [items, total] = await Promise.all([
        tx.appointment.findMany({
          where,
          orderBy: [{ scheduledDate: "asc" }, { startTime: "asc" }],
          skip: (input.page - 1) * input.pageSize,
          take: input.pageSize,
          include: APPOINTMENT_INCLUDE,
        }),
        tx.appointment.count({ where }),
      ]);
      return { items, total, page: input.page, pageSize: input.pageSize };
    });
  }

  async calendar(
    actor: AuthenticatedUser,
    input: { from: string; to: string; doctorId?: string; departmentId?: string },
  ) {
    if (!isDateString(input.from) || !isDateString(input.to)) {
      throw AppException.unprocessable("DATE_INVALID", "The date range is not valid");
    }
    const timeZone = hospitalTimezone();
    const fromBounds = zonedDayBounds(input.from, timeZone);
    const toBounds = zonedDayBounds(input.to, timeZone);
    if (toBounds.dayEnd <= fromBounds.dayStart) {
      throw AppException.unprocessable("DATE_RANGE_INVALID", "The end date must be after the start date");
    }
    const spanDays = Math.round((toBounds.dayEnd.getTime() - fromBounds.dayStart.getTime()) / 86_400_000);
    if (spanDays > 62) {
      throw AppException.unprocessable("DATE_RANGE_INVALID", "The calendar range can cover at most 62 days");
    }

    const where: Prisma.AppointmentWhereInput = {
      deletedAt: null,
      scheduledDate: { gte: fromBounds.dayStart, lt: toBounds.dayEnd },
      ...(input.departmentId ? { departmentId: input.departmentId } : {}),
    };
    if (isDoctorScoped(actor)) {
      if (input.doctorId && input.doctorId !== actor.id) return { items: [] };
      where.doctorId = actor.id;
    } else if (input.doctorId) {
      where.doctorId = input.doctorId;
    }

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const items = await tx.appointment.findMany({
        where,
        orderBy: [{ scheduledDate: "asc" }, { startTime: "asc" }],
        take: 600,
        include: APPOINTMENT_INCLUDE,
      });
      return { items };
    });
  }

  async get(actor: AuthenticatedUser, id: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const row = await tx.appointment.findFirst({
        where: { id, deletedAt: null },
        include: APPOINTMENT_DETAIL_INCLUDE,
      });
      if (!row || !canSeeAppointment(actor, row.doctorId)) {
        throw AppException.notFound("Appointment");
      }
      let auditEvents: Array<{
        id: string;
        action: string;
        actorEmail: string | null;
        createdAt: Date;
        metadata: unknown;
      }> = [];
      if (hasPermission(actor, "audit_logs.view")) {
        const events = await tx.auditLog.findMany({
          where: { resourceType: "appointments", resourceId: id },
          orderBy: { id: "desc" },
          take: 25,
          select: { id: true, action: true, actorEmail: true, createdAt: true, metadata: true },
        });
        auditEvents = events.map((event) => ({ ...event, id: event.id.toString() }));
      }
      return { ...row, auditEvents };
    });
  }

  async patientHistory(actor: AuthenticatedUser, patientId: string) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const patient = await tx.patient.findFirst({
        where: { id: patientId, deletedAt: null },
        select: { id: true },
      });
      if (!patient) throw AppException.notFound("Patient");

      return tx.appointment.findMany({
        where: {
          patientId,
          deletedAt: null,
          ...(isDoctorScoped(actor) ? { doctorId: actor.id } : {}),
        },
        orderBy: [{ scheduledDate: "desc" }, { startTime: "desc" }],
        include: APPOINTMENT_INCLUDE,
      });
    });
  }

  /** Doctors and departments the booking form can use. */
  async options(actor: AuthenticatedUser) {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [doctors, departments] = await Promise.all([
        tx.user.findMany({
          where: {
            isActive: true,
            deletedAt: null,
            roles: { some: { role: { slug: "doctor" } } },
          },
          orderBy: { fullName: "asc" },
          select: {
            id: true,
            fullName: true,
            staffNumber: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
          },
        }),
        tx.department.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: { name: "asc" },
          select: { id: true, code: true, name: true },
        }),
      ]);

      return {
        doctors: doctors.map((doctor) => ({
          id: doctor.id,
          fullName: doctor.fullName,
          staffNumber: doctor.staffNumber,
          departmentId: doctor.departmentId,
          departmentName: doctor.department?.name ?? null,
        })),
        departments,
      };
    });
  }

  /** Free slots for one doctor and date, from the configured schedule. */
  async availableSlots(actor: AuthenticatedUser, doctorId: string, date: string) {
    if (!isDateString(date)) {
      throw AppException.unprocessable("DATE_INVALID", "The date is not valid");
    }
    const timeZone = hospitalTimezone();
    const { dayStart, dayEnd } = zonedDayBounds(date, timeZone);

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await findDoctor(tx, doctorId);
      const context = await loadScheduleContext(tx, doctorId, date, dayStart, dayEnd);
      return computeAvailableSlots({
        date,
        timeZone,
        now: new Date(),
        schedules: context.schedules,
        timeOff: context.timeOff,
        booked: context.booked,
      });
    });
  }

  /** Counters for the appointments workspace header. */
  async overview(actor: AuthenticatedUser) {
    const timeZone = hospitalTimezone();
    const now = new Date();
    const today = localDateString(now, timeZone);
    const { dayStart, dayEnd } = zonedDayBounds(today, timeZone);
    const weekStartDate = addDays(today, -((weekdayOfDate(today) + 6) % 7));
    const weekStart = zonedDayBounds(weekStartDate, timeZone).dayStart;
    const weekEnd = zonedDayBounds(addDays(weekStartDate, 7), timeZone).dayStart;

    const base: Prisma.AppointmentWhereInput = {
      deletedAt: null,
      ...(isDoctorScoped(actor) ? { doctorId: actor.id } : {}),
    };

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const [
        total,
        todayRows,
        pendingRequests,
        confirmed,
        completed,
        cancelled,
        noShow,
        upcoming,
        weekTotal,
      ] = await Promise.all([
        tx.appointment.count({ where: { ...base } }),
        tx.appointment.findMany({
          where: { ...base, scheduledDate: { gte: dayStart, lt: dayEnd } },
          select: { status: true },
        }),
        tx.appointment.count({ where: { ...base, status: { in: PENDING_STATUSES } } }),
        tx.appointment.count({ where: { ...base, status: AppointmentStatus.CONFIRMED } }),
        tx.appointment.count({ where: { ...base, status: AppointmentStatus.COMPLETED } }),
        tx.appointment.count({ where: { ...base, status: AppointmentStatus.CANCELLED } }),
        tx.appointment.count({ where: { ...base, status: AppointmentStatus.NO_SHOW } }),
        tx.appointment.count({
          where: { ...base, status: { in: ACTIVE_STATUSES }, scheduledDate: { gte: dayEnd } },
        }),
        tx.appointment.count({ where: { ...base, scheduledDate: { gte: weekStart, lt: weekEnd } } }),
      ]);

      const count = (status: AppointmentStatus) =>
        todayRows.filter((row) => row.status === status).length;

      return {
        today,
        total,
        todayTotal: todayRows.length,
        todayRequested: count(AppointmentStatus.REQUESTED),
        todayPending: count(AppointmentStatus.PENDING_CONFIRMATION),
        todayScheduled: count(AppointmentStatus.PENDING_CONFIRMATION),
        todayConfirmed: count(AppointmentStatus.CONFIRMED),
        todayCheckedIn: count(AppointmentStatus.CHECKED_IN),
        todayInProgress: count(AppointmentStatus.IN_PROGRESS),
        todayCompleted: count(AppointmentStatus.COMPLETED),
        todayCancelled: count(AppointmentStatus.CANCELLED),
        todayNoShow: count(AppointmentStatus.NO_SHOW),
        todayRescheduled: count(AppointmentStatus.RESCHEDULED),
        pendingRequests,
        confirmed,
        completed,
        cancelled,
        noShow,
        upcoming,
        weekTotal,
      };
    });
  }

  // ── Booking and workflow ─────────────────────────────────────────────────

  async create(actor: AuthenticatedUser, dto: CreateAppointmentDto) {
    if (!isDateString(dto.scheduledDate)) {
      throw AppException.unprocessable("DATE_INVALID", "The appointment date is not valid");
    }
    const timeZone = hospitalTimezone();
    const { dayStart, dayEnd } = zonedDayBounds(dto.scheduledDate, timeZone);
    const lockKey = `${dto.doctorId}:${dto.scheduledDate}`;

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await acquireDoctorDayLock(tx, lockKey);

      const patient = await tx.patient.findFirst({
        where: { id: dto.patientId, deletedAt: null },
        select: { id: true, status: true, firstName: true, lastName: true },
      });
      if (!patient) throw AppException.notFound("Patient");
      if (patient.status !== "ACTIVE") {
        throw AppException.unprocessable(
          "PATIENT_NOT_ACTIVE",
          "Only an active patient can book an appointment",
        );
      }

      const doctor = await findDoctor(tx, dto.doctorId);
      await findDepartment(tx, dto.departmentId);

      const context = await loadScheduleContext(tx, dto.doctorId, dto.scheduledDate, dayStart, dayEnd);
      const { startTime, endTime, duration } = resolveScheduledTimes(
        {
          date: dto.scheduledDate,
          startTime: dto.startTime,
          endTime: dto.endTime,
          duration: dto.duration,
        },
        context.schedules,
        context.timeOff,
      );

      await assertNoConflict(tx, {
        doctorId: dto.doctorId,
        dayStart,
        dayEnd,
        startTime,
        endTime,
      });

      let created: { id: string };
      try {
        created = await tx.appointment.create({
          data: {
            patientId: dto.patientId,
            doctorId: dto.doctorId,
            departmentId: dto.departmentId,
            appointmentType: dto.appointmentType ?? AppointmentType.CHECKUP,
            scheduledDate: dayStart,
            startTime,
            endTime,
            duration,
            status: AppointmentStatus.PENDING_CONFIRMATION,
            priority: dto.priority ?? AppointmentPriority.ROUTINE,
            bookingSource: dto.bookingSource ?? AppointmentSource.RECEPTION,
            reason: dto.reason.trim(),
            notes: clean(dto.notes),
            createdById: actor.id,
            updatedById: actor.id,
          },
          select: { id: true },
        });
      } catch (error) {
        if (isConflictIndex(error)) {
          throw AppException.conflict(
            "APPOINTMENT_CONFLICT",
            "This doctor already has an appointment at this time",
          );
        }
        throw error;
      }

      await tx.appointmentStatusLog.create({
        data: {
          appointmentId: created.id,
          status: AppointmentStatus.PENDING_CONFIRMATION,
          changedById: actor.id,
          reason: "Appointment booked",
        },
      });

      const after = await tx.appointment.findUniqueOrThrow({
        where: { id: created.id },
        include: APPOINTMENT_DETAIL_INCLUDE,
      });

      await notifyUser(
        tx,
        actor,
        doctor.id,
        "New appointment request",
        `${patient.firstName} ${patient.lastName} was booked for ${dto.scheduledDate} at ${startTime}.`,
        created.id,
      );

      await this.audit.record(
        {
          actor,
          action: "appointments.create",
          resourceType: "appointments",
          resourceId: created.id,
          after,
          metadata: {
            scheduledDate: dto.scheduledDate,
            startTime,
            doctorId: dto.doctorId,
            bookingSource: dto.bookingSource ?? AppointmentSource.RECEPTION,
          },
        },
        tx,
      );

      return after;
    });
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateAppointmentDto) {
    const timeZone = hospitalTimezone();
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await lockAppointment(tx, id);
      const before = await tx.appointment.findFirst({
        where: { id, deletedAt: null },
        include: APPOINTMENT_DETAIL_INCLUDE,
      });
      if (!before) throw AppException.notFound("Appointment");
      if (!canSeeAppointment(actor, before.doctorId)) throw AppException.notFound("Appointment");
      if (TERMINAL_STATUSES.includes(before.status)) {
        throw AppException.conflict(
          "APPOINTMENT_CLOSED",
          "A completed, cancelled or missed appointment cannot be changed",
        );
      }

      const dateStr = dto.scheduledDate ?? localDateString(before.scheduledDate, timeZone);
      if (!isDateString(dateStr)) {
        throw AppException.unprocessable("DATE_INVALID", "The appointment date is not valid");
      }
      const doctorId = dto.doctorId ?? before.doctorId;
      const departmentId = dto.departmentId ?? before.departmentId;

      const slotFieldsChanged =
        dto.scheduledDate !== undefined ||
        dto.startTime !== undefined ||
        dto.endTime !== undefined ||
        dto.duration !== undefined ||
        (dto.doctorId !== undefined && dto.doctorId !== before.doctorId);

      if (slotFieldsChanged) {
        assertPermission(actor, "appointments.reschedule", "Rescheduling an appointment needs appointments.reschedule");
        if (before.status === AppointmentStatus.CHECKED_IN || before.status === AppointmentStatus.IN_PROGRESS) {
          throw AppException.conflict(
            "APPOINTMENT_NOT_RESCHEDULABLE",
            "A checked-in or in-progress appointment cannot be rescheduled",
          );
        }
      }

      if (dto.doctorId && dto.doctorId !== before.doctorId) await findDoctor(tx, dto.doctorId);
      if (dto.departmentId && dto.departmentId !== before.departmentId) {
        await findDepartment(tx, dto.departmentId);
      }

      let scheduledDate = before.scheduledDate;
      let startTime = before.startTime;
      let endTime = before.endTime;
      let duration = before.duration;

      if (slotFieldsChanged) {
        const { dayStart, dayEnd } = zonedDayBounds(dateStr, timeZone);
        await acquireDoctorDayLock(tx, `${doctorId}:${dateStr}`);
        const context = await loadScheduleContext(tx, doctorId, dateStr, dayStart, dayEnd);
        const resolved = resolveScheduledTimes(
          {
            date: dateStr,
            startTime: dto.startTime ?? before.startTime,
            endTime: dto.endTime,
            duration: dto.duration,
            fallbackDuration: dto.startTime ? undefined : before.duration,
            previousEndTime: before.endTime,
          },
          context.schedules,
          context.timeOff,
        );
        startTime = resolved.startTime;
        endTime = resolved.endTime;
        duration = resolved.duration;
        scheduledDate = dayStart;
        await assertNoConflict(tx, { doctorId, dayStart, dayEnd, startTime, endTime, excludeId: id });
      }

      const status = slotFieldsChanged ? AppointmentStatus.RESCHEDULED : before.status;

      let after;
      try {
        after = await tx.appointment.update({
          where: { id },
          data: {
            doctorId,
            departmentId,
            appointmentType: dto.appointmentType ?? before.appointmentType,
            priority: dto.priority ?? before.priority,
            bookingSource: dto.bookingSource ?? before.bookingSource,
            scheduledDate,
            startTime,
            endTime,
            duration,
            status,
            rescheduleCount: slotFieldsChanged ? { increment: 1 } : undefined,
            reason: dto.reason !== undefined ? dto.reason.trim() : before.reason,
            notes: dto.notes !== undefined ? clean(dto.notes) : before.notes,
            updatedById: actor.id,
          },
          include: APPOINTMENT_DETAIL_INCLUDE,
        });
      } catch (error) {
        if (isConflictIndex(error)) {
          throw AppException.conflict(
            "APPOINTMENT_CONFLICT",
            "This doctor already has an appointment at this time",
          );
        }
        throw error;
      }

      if (slotFieldsChanged) {
        await tx.appointmentStatusLog.create({
          data: {
            appointmentId: id,
            status: AppointmentStatus.RESCHEDULED,
            changedById: actor.id,
            reason: `Moved from ${formatSlot(before.scheduledDate, before.startTime, timeZone)} to ${dateStr} ${startTime}`,
          },
        });
        await notifyUser(
          tx,
          actor,
          doctorId,
          "Appointment rescheduled",
          `Appointment moved to ${dateStr} at ${startTime}.`,
          id,
        );
      }

      await this.audit.record(
        {
          actor,
          action: slotFieldsChanged ? "appointments.reschedule" : "appointments.update",
          resourceType: "appointments",
          resourceId: id,
          before,
          after,
          metadata: { rescheduled: slotFieldsChanged },
        },
        tx,
      );

      return after;
    });
  }

  async reschedule(actor: AuthenticatedUser, id: string, dto: RescheduleAppointmentDto) {
    const timeZone = hospitalTimezone();
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await lockAppointment(tx, id);
      const before = await tx.appointment.findFirst({
        where: { id, deletedAt: null },
        include: APPOINTMENT_DETAIL_INCLUDE,
      });
      if (!before) throw AppException.notFound("Appointment");
      if (!canSeeAppointment(actor, before.doctorId)) throw AppException.notFound("Appointment");
      if (TERMINAL_STATUSES.includes(before.status)) {
        throw AppException.conflict("APPOINTMENT_CLOSED", "A closed appointment cannot be rescheduled");
      }
      if (before.status === AppointmentStatus.CHECKED_IN || before.status === AppointmentStatus.IN_PROGRESS) {
        throw AppException.conflict(
          "APPOINTMENT_NOT_RESCHEDULABLE",
          "A checked-in or in-progress appointment cannot be rescheduled",
        );
      }

      const currentDate = localDateString(before.scheduledDate, timeZone);
      const dateStr = dto.scheduledDate ?? currentDate;
      if (!isDateString(dateStr)) {
        throw AppException.unprocessable("DATE_INVALID", "The appointment date is not valid");
      }
      const doctorId = dto.doctorId ?? before.doctorId;
      const departmentId = dto.departmentId ?? before.departmentId;
      if (doctorId !== before.doctorId) await findDoctor(tx, doctorId);
      if (departmentId !== before.departmentId) await findDepartment(tx, departmentId);

      const { dayStart, dayEnd } = zonedDayBounds(dateStr, timeZone);
      await acquireDoctorDayLock(tx, `${doctorId}:${dateStr}`);
      const context = await loadScheduleContext(tx, doctorId, dateStr, dayStart, dayEnd);
      const resolved = resolveScheduledTimes(
        {
          date: dateStr,
          startTime: dto.startTime ?? before.startTime,
          endTime: dto.endTime,
          duration: dto.duration,
          fallbackDuration: dto.startTime ? undefined : before.duration,
          previousEndTime: before.endTime,
        },
        context.schedules,
        context.timeOff,
      );

      if (
        dateStr === currentDate &&
        resolved.startTime === before.startTime &&
        resolved.endTime === before.endTime &&
        doctorId === before.doctorId
      ) {
        throw AppException.unprocessable("RESCHEDULE_UNCHANGED", "Choose a different date, time or doctor");
      }

      await assertNoConflict(tx, {
        doctorId,
        dayStart,
        dayEnd,
        startTime: resolved.startTime,
        endTime: resolved.endTime,
        excludeId: id,
      });

      let after;
      try {
        after = await tx.appointment.update({
          where: { id },
          data: {
            doctorId,
            departmentId,
            scheduledDate: dayStart,
            startTime: resolved.startTime,
            endTime: resolved.endTime,
            duration: resolved.duration,
            status: AppointmentStatus.RESCHEDULED,
            rescheduleCount: { increment: 1 },
            updatedById: actor.id,
          },
          include: APPOINTMENT_DETAIL_INCLUDE,
        });
      } catch (error) {
        if (isConflictIndex(error)) {
          throw AppException.conflict(
            "APPOINTMENT_CONFLICT",
            "This doctor already has an appointment at this time",
          );
        }
        throw error;
      }

      const logReason =
        clean(dto.reason) ??
        `Moved from ${formatSlot(before.scheduledDate, before.startTime, timeZone)} to ${dateStr} ${resolved.startTime}`;
      await tx.appointmentStatusLog.create({
        data: {
          appointmentId: id,
          status: AppointmentStatus.RESCHEDULED,
          changedById: actor.id,
          reason: logReason,
        },
      });

      await notifyUser(
        tx,
        actor,
        doctorId,
        "Appointment rescheduled",
        `Appointment moved to ${dateStr} at ${resolved.startTime}.`,
        id,
      );

      await this.audit.record(
        {
          actor,
          action: "appointments.reschedule",
          resourceType: "appointments",
          resourceId: id,
          before,
          after,
          metadata: {
            from: { date: currentDate, startTime: before.startTime, doctorId: before.doctorId },
            to: { date: dateStr, startTime: resolved.startTime, doctorId },
            reason: clean(dto.reason),
          },
        },
        tx,
      );

      return after;
    });
  }

  async updateStatus(actor: AuthenticatedUser, id: string, dto: UpdateAppointmentStatusDto) {
    const required = PERMISSION_BY_STATUS[dto.status] ?? "appointments.update";
    assertPermission(actor, required, `Changing an appointment to ${dto.status} needs ${required}`);

    return this.applyStatus(actor, id, dto.status, dto.reason, "appointments.status", {
      auditAction: actionForStatus(dto.status),
      notifyTitle: titleForStatus(dto.status),
    });
  }

  async confirm(actor: AuthenticatedUser, id: string, reason?: string) {
    return this.applyStatus(actor, id, AppointmentStatus.CONFIRMED, reason, "appointments.confirm", {
      auditAction: "appointments.confirm",
      notifyTitle: "Appointment confirmed",
    });
  }

  async cancel(actor: AuthenticatedUser, id: string, dto: CancelAppointmentDto) {
    const reason = clean(dto.reason);
    return this.applyStatus(actor, id, AppointmentStatus.CANCELLED, reason ?? undefined, "appointments.cancel", {
      auditAction: "appointments.cancel",
      notifyTitle: "Appointment cancelled",
      extraAudit: { reason },
      cancellationReason: reason ?? "Appointment cancelled",
    });
  }

  async checkIn(actor: AuthenticatedUser, id: string) {
    return this.applyStatus(actor, id, AppointmentStatus.CHECKED_IN, "Patient checked in", "appointments.checkin", {
      auditAction: "appointments.check_in",
      notifyTitle: "Patient checked in",
      allowedFrom: [AppointmentStatus.CONFIRMED, AppointmentStatus.RESCHEDULED],
      idempotent: true,
    });
  }

  async start(actor: AuthenticatedUser, id: string) {
    return this.applyStatus(actor, id, AppointmentStatus.IN_PROGRESS, "Consultation started", "appointments.update", {
      auditAction: "appointments.start",
      notifyTitle: "Consultation started",
      allowedFrom: [AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN],
    });
  }

  async complete(actor: AuthenticatedUser, id: string, reason?: string) {
    return this.applyStatus(actor, id, AppointmentStatus.COMPLETED, reason, "appointments.complete", {
      auditAction: "appointments.complete",
      notifyTitle: "Appointment completed",
      allowedFrom: [AppointmentStatus.IN_PROGRESS],
    });
  }

  async noShow(actor: AuthenticatedUser, id: string, reason?: string) {
    return this.applyStatus(actor, id, AppointmentStatus.NO_SHOW, reason, "appointments.update", {
      auditAction: "appointments.no_show",
      notifyTitle: "Appointment marked as no-show",
      allowedFrom: [
        AppointmentStatus.CONFIRMED,
        AppointmentStatus.CHECKED_IN,
        AppointmentStatus.RESCHEDULED,
      ],
    });
  }

  private async applyStatus(
    actor: AuthenticatedUser,
    id: string,
    target: AppointmentStatus,
    reason: string | undefined,
    permission?: string,
    options: {
      auditAction: string;
      notifyTitle: string;
      allowedFrom?: AppointmentStatus[];
      idempotent?: boolean;
      extraAudit?: Record<string, unknown>;
      cancellationReason?: string;
    } = { auditAction: "appointments.status", notifyTitle: "Appointment updated" },
  ) {
    if (permission) assertPermission(actor, permission, `This action needs ${permission}`);
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      await lockAppointment(tx, id);
      const before = await tx.appointment.findFirst({
        where: { id, deletedAt: null },
        include: APPOINTMENT_DETAIL_INCLUDE,
      });
      if (!before) throw AppException.notFound("Appointment");
      if (!canSeeAppointment(actor, before.doctorId)) throw AppException.notFound("Appointment");

      if (before.status === target && options.idempotent) {
        return before;
      }
      if (TERMINAL_STATUSES.includes(before.status)) {
        throw AppException.conflict("APPOINTMENT_CLOSED", "This appointment is already closed");
      }
      if (before.status === target) {
        throw AppException.unprocessable(
          "STATUS_UNCHANGED",
          "The appointment already has this status",
        );
      }
      const allowed = options.allowedFrom
        ? options.allowedFrom.includes(before.status)
        : (TRANSITIONS[before.status] ?? []).includes(target);
      if (!allowed) {
        throw AppException.unprocessable(
          "STATUS_TRANSITION_INVALID",
          `An appointment cannot move from ${before.status} to ${target}`,
        );
      }

      const now = new Date();
      const after = await tx.appointment.update({
        where: { id },
        data: {
          status: target,
          updatedById: actor.id,
          ...(target === AppointmentStatus.CHECKED_IN ? { checkedInAt: now } : {}),
          ...(target === AppointmentStatus.IN_PROGRESS && !before.checkedInAt ? { checkedInAt: now } : {}),
          ...(target === AppointmentStatus.CANCELLED && options.cancellationReason
            ? { cancellationReason: options.cancellationReason }
            : {}),
        },
        include: APPOINTMENT_DETAIL_INCLUDE,
      });

      await tx.appointmentStatusLog.create({
        data: {
          appointmentId: id,
          status: target,
          changedById: actor.id,
          reason: clean(reason) ?? options.notifyTitle,
        },
      });

      const patientName = `${before.patient.firstName} ${before.patient.lastName}`;
      await notifyUser(
        tx,
        actor,
        before.doctorId,
        options.notifyTitle,
        `${patientName}: appointment ${target.toLowerCase().replace(/_/g, " ")}.`,
        id,
      );

      await this.audit.record(
        {
          actor,
          action: options.auditAction,
          resourceType: "appointments",
          resourceId: id,
          before,
          after,
          metadata: { from: before.status, to: target, reason: clean(reason), ...(options.extraAudit ?? {}) },
        },
        tx,
      );

      return after;
    });
  }

  // ── Doctor schedules and time off ────────────────────────────────────────

  async getSchedules(actor: AuthenticatedUser, doctorId?: string) {
    const targetDoctor = resolveScheduleDoctorId(actor, doctorId);
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const doctor = await tx.user.findFirst({
        where: {
          id: targetDoctor,
          deletedAt: null,
          roles: { some: { role: { slug: "doctor" } } },
        },
        select: { id: true, fullName: true, departmentId: true },
      });
      if (!doctor) throw AppException.notFound("Doctor");

      const [schedules, timeOff] = await Promise.all([
        tx.doctorSchedule.findMany({
          where: { doctorId: targetDoctor },
          orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
          include: { breaks: { orderBy: { startTime: "asc" } } },
        }),
        tx.doctorTimeOff.findMany({
          where: { doctorId: targetDoctor },
          orderBy: [{ date: "asc" }, { startTime: "asc" }],
        }),
      ]);

      return {
        doctorId: doctor.id,
        doctorName: doctor.fullName,
        schedules,
        timeOff: timeOff.map((row) => ({ ...row, date: toDateOnly(row.date) })),
      };
    });
  }

  async setSchedules(actor: AuthenticatedUser, doctorId: string, dto: SetDoctorScheduleDto) {
    assertPermission(actor, "appointments.manage_schedule", "Changing a schedule needs appointments.manage_schedule");
    assertScheduleScope(actor, doctorId);
    const blocks = validateScheduleBlocks(dto.blocks);

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const doctor = await tx.user.findFirst({
        where: {
          id: doctorId,
          isActive: true,
          deletedAt: null,
          roles: { some: { role: { slug: "doctor" } } },
        },
        select: { id: true },
      });
      if (!doctor) throw AppException.unprocessable("DOCTOR_NOT_FOUND", "The selected doctor was not found");

      const before = await tx.doctorSchedule.findMany({
        where: { doctorId },
        include: { breaks: true },
      });

      await tx.doctorSchedule.deleteMany({ where: { doctorId } });
      for (const block of blocks) {
        await tx.doctorSchedule.create({
          data: {
            doctorId,
            dayOfWeek: block.dayOfWeek,
            startTime: block.startTime,
            endTime: block.endTime,
            slotMinutes: block.slotMinutes,
            isActive: block.isActive ?? true,
            createdById: actor.id,
            updatedById: actor.id,
            breaks: {
              create: (block.breaks ?? []).map((row) => ({
                startTime: row.startTime,
                endTime: row.endTime,
                label: clean(row.label),
              })),
            },
          },
        });
      }

      const after = await tx.doctorSchedule.findMany({
        where: { doctorId },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        include: { breaks: { orderBy: { startTime: "asc" } } },
      });

      await this.audit.record(
        {
          actor,
          action: "appointments.schedule.update",
          resourceType: "appointments",
          resourceId: doctorId,
          before,
          after,
          metadata: { doctorId, blockCount: blocks.length },
        },
        tx,
      );

      return { doctorId, schedules: after };
    });
  }

  async addTimeOff(actor: AuthenticatedUser, doctorId: string, dto: CreateTimeOffDto) {
    assertPermission(actor, "appointments.manage_schedule", "Changing time off needs appointments.manage_schedule");
    assertScheduleScope(actor, doctorId);
    if (!isDateString(dto.date)) {
      throw AppException.unprocessable("DATE_INVALID", "The date is not valid");
    }
    const timeZone = hospitalTimezone();
    if (dto.date < localDateString(new Date(), timeZone)) {
      throw AppException.unprocessable("DATE_IN_PAST", "Time off cannot be added for a past date");
    }
    if ((dto.startTime && !dto.endTime) || (!dto.startTime && dto.endTime)) {
      throw AppException.unprocessable("TIME_RANGE_INVALID", "Give both a start time and an end time");
    }
    if (dto.startTime && dto.endTime && isTimeString(dto.startTime) && isTimeString(dto.endTime)) {
      if (timeToMinutes(dto.endTime) <= timeToMinutes(dto.startTime)) {
        throw AppException.unprocessable("TIME_RANGE_INVALID", "The end time must be after the start time");
      }
    }

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const doctor = await tx.user.findFirst({
        where: {
          id: doctorId,
          deletedAt: null,
          roles: { some: { role: { slug: "doctor" } } },
        },
        select: { id: true },
      });
      if (!doctor) throw AppException.notFound("Doctor");

      const created = await tx.doctorTimeOff.create({
        data: {
          doctorId,
          date: new Date(`${dto.date}T00:00:00.000Z`),
          startTime: dto.startTime ?? null,
          endTime: dto.endTime ?? null,
          reason: clean(dto.reason),
          createdById: actor.id,
        },
      });

      await this.audit.record(
        {
          actor,
          action: "appointments.time_off.create",
          resourceType: "appointments",
          resourceId: created.id,
          after: created,
          metadata: { doctorId },
        },
        tx,
      );

      return { ...created, date: toDateOnly(created.date) };
    });
  }

  async removeTimeOff(actor: AuthenticatedUser, timeOffId: string) {
    assertPermission(actor, "appointments.manage_schedule", "Changing time off needs appointments.manage_schedule");
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const row = await tx.doctorTimeOff.findUnique({ where: { id: timeOffId } });
      if (!row) throw AppException.notFound("Time off");
      assertScheduleScope(actor, row.doctorId);
      await tx.doctorTimeOff.delete({ where: { id: timeOffId } });
      await this.audit.record(
        {
          actor,
          action: "appointments.time_off.delete",
          resourceType: "appointments",
          resourceId: timeOffId,
          before: row,
          metadata: { doctorId: row.doctorId },
        },
        tx,
      );
      return { id: timeOffId, deleted: true };
    });
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function hasPermission(actor: AuthenticatedUser, key: string): boolean {
  if (!actor.permissions) return false;
  if (typeof (actor.permissions as Set<string>).has === "function") {
    return (actor.permissions as Set<string>).has(key);
  }
  return (actor.permissions as unknown as string[]).includes(key);
}

function assertPermission(actor: AuthenticatedUser, key: string, message: string): void {
  if (!hasPermission(actor, key)) {
    throw AppException.forbidden(message, "FORBIDDEN");
  }
}

function isDoctorScoped(actor: AuthenticatedUser): boolean {
  const roles = actor.roleSlugs ?? [];
  return roles.includes("doctor") && !roles.some((role) => BROAD_APPOINTMENT_ROLES.has(role));
}

function canSeeAppointment(actor: AuthenticatedUser, doctorId: string): boolean {
  return !isDoctorScoped(actor) || doctorId === actor.id;
}

function resolveScheduleDoctorId(actor: AuthenticatedUser, doctorId?: string): string {
  if (doctorId) {
    if (isDoctorScoped(actor) && doctorId !== actor.id) {
      throw AppException.forbidden("You can only view your own schedule");
    }
    return doctorId;
  }
  if (actor.roleSlugs?.includes("doctor")) return actor.id;
  throw AppException.unprocessable("DOCTOR_REQUIRED", "Choose a doctor");
}

function assertScheduleScope(actor: AuthenticatedUser, doctorId: string): void {
  if (isDoctorScoped(actor) && doctorId !== actor.id) {
    throw AppException.forbidden("You can only change your own schedule");
  }
}

function actionForStatus(status: AppointmentStatus): string {
  switch (status) {
    case AppointmentStatus.CONFIRMED:
      return "appointments.confirm";
    case AppointmentStatus.CANCELLED:
      return "appointments.cancel";
    case AppointmentStatus.CHECKED_IN:
      return "appointments.check_in";
    case AppointmentStatus.IN_PROGRESS:
      return "appointments.start";
    case AppointmentStatus.COMPLETED:
      return "appointments.complete";
    case AppointmentStatus.NO_SHOW:
      return "appointments.no_show";
    case AppointmentStatus.RESCHEDULED:
      return "appointments.reschedule";
    default:
      return "appointments.status";
  }
}

function titleForStatus(status: AppointmentStatus): string {
  switch (status) {
    case AppointmentStatus.CONFIRMED:
      return "Appointment confirmed";
    case AppointmentStatus.CANCELLED:
      return "Appointment cancelled";
    case AppointmentStatus.CHECKED_IN:
      return "Patient checked in";
    case AppointmentStatus.IN_PROGRESS:
      return "Consultation started";
    case AppointmentStatus.COMPLETED:
      return "Appointment completed";
    case AppointmentStatus.NO_SHOW:
      return "Appointment marked as no-show";
    case AppointmentStatus.RESCHEDULED:
      return "Appointment rescheduled";
    default:
      return "Appointment updated";
  }
}

async function findDoctor(tx: Prisma.TransactionClient, doctorId: string) {
  const doctor = await tx.user.findFirst({
    where: {
      id: doctorId,
      isActive: true,
      deletedAt: null,
      roles: { some: { role: { slug: "doctor" } } },
    },
    select: { id: true, fullName: true },
  });
  if (!doctor) {
    throw AppException.unprocessable("DOCTOR_NOT_FOUND", "The selected doctor was not found");
  }
  return doctor;
}

async function findDepartment(tx: Prisma.TransactionClient, departmentId: string) {
  const department = await tx.department.findFirst({
    where: { id: departmentId, isActive: true, deletedAt: null },
    select: { id: true },
  });
  if (!department) {
    throw AppException.unprocessable("DEPARTMENT_NOT_ACTIVE", "The selected department is not active");
  }
  return department;
}

/**
 * Serialises bookings for one doctor and one hospital-local date. Together
 * with the overlap query and the unique index this prevents two concurrent
 * requests from taking overlapping time.
 */
async function acquireDoctorDayLock(tx: Prisma.TransactionClient, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

async function loadScheduleContext(
  tx: Prisma.TransactionClient,
  doctorId: string,
  date: string,
  dayStart: Date,
  dayEnd: Date,
): Promise<ScheduleContext> {
  const [schedules, timeOff, booked] = await Promise.all([
    tx.doctorSchedule.findMany({
      where: { doctorId, isActive: true },
      include: { breaks: true },
    }),
    tx.doctorTimeOff.findMany({
      where: { doctorId, date: new Date(`${date}T00:00:00.000Z`) },
    }),
    tx.appointment.findMany({
      where: {
        doctorId,
        deletedAt: null,
        status: { in: ACTIVE_STATUSES },
        scheduledDate: { gte: dayStart, lt: dayEnd },
      },
      select: { startTime: true, endTime: true },
    }),
  ]);

  return {
    schedules: schedules.map((row) => ({
      dayOfWeek: row.dayOfWeek,
      startTime: row.startTime,
      endTime: row.endTime,
      slotMinutes: row.slotMinutes,
      isActive: row.isActive,
      breaks: row.breaks.map((item) => ({ startTime: item.startTime, endTime: item.endTime })),
    })),
    timeOff: timeOff.map((row) => ({
      date: toDateOnly(row.date),
      startTime: row.startTime,
      endTime: row.endTime,
    })),
    booked: booked.map((row) => ({ startTime: row.startTime, endTime: row.endTime })),
  };
}

/** Resolves end time from the doctor's slot length, then validates the slot. */
function resolveScheduledTimes(
  input: {
    date: string;
    startTime: string;
    endTime?: string;
    duration?: number;
    fallbackDuration?: number;
    previousEndTime?: string;
  },
  schedules: ScheduleBlock[],
  timeOff: TimeOffWindow[],
): { startTime: string; endTime: string; duration: number } {
  if (!isTimeString(input.startTime)) {
    throw AppException.unprocessable("TIME_INVALID", "The start time is not valid");
  }
  if (input.endTime !== undefined && !isTimeString(input.endTime)) {
    throw AppException.unprocessable("TIME_INVALID", "The end time is not valid");
  }
  const start = timeToMinutes(input.startTime);
  let endMinutes: number;
  if (input.endTime) {
    endMinutes = timeToMinutes(input.endTime);
  } else if (input.duration !== undefined) {
    endMinutes = start + input.duration;
  } else if (input.fallbackDuration !== undefined && input.previousEndTime) {
    // Keep the current duration when only the start time changes.
    endMinutes = start + input.fallbackDuration;
  } else {
    const block = schedules.find(
      (candidate) =>
        candidate.dayOfWeek === weekdayOfDate(input.date) &&
        candidate.isActive !== false &&
        start >= timeToMinutes(candidate.startTime) &&
        start < timeToMinutes(candidate.endTime),
    );
    endMinutes = start + (block?.slotMinutes ?? 30);
  }
  if (endMinutes > 24 * 60) {
    throw AppException.unprocessable("TIME_RANGE_INVALID", "The appointment must end within the same day");
  }
  const endTime = minutesToTime(endMinutes);

  const check = validateAgainstSchedule({
    date: input.date,
    startTime: input.startTime,
    endTime,
    schedules,
    timeOff,
  });
  if (!check.ok) {
    throw AppException.unprocessable(check.code, check.message);
  }
  return {
    startTime: check.result.startTime,
    endTime: check.result.endTime,
    duration: check.result.duration,
  };
}

function validateScheduleBlocks(blocks: SetDoctorScheduleDto["blocks"]) {
  const seen: Array<{ dayOfWeek: number; startTime: string; endTime: string }> = [];
  const cleaned = blocks.map((block, index) => {
    if (!isTimeString(block.startTime) || !isTimeString(block.endTime)) {
      throw AppException.unprocessable("TIME_INVALID", `Block ${index + 1} has an invalid time`);
    }
    const start = timeToMinutes(block.startTime);
    const end = timeToMinutes(block.endTime);
    if (end <= start) {
      throw AppException.unprocessable("TIME_RANGE_INVALID", `Block ${index + 1}: end time must be after start time`);
    }
    if (block.dayOfWeek < 0 || block.dayOfWeek > 6) {
      throw AppException.unprocessable("DAY_INVALID", `Block ${index + 1}: weekday must be 0 to 6`);
    }
    const clash = seen.find(
      (other) =>
        other.dayOfWeek === block.dayOfWeek &&
        timeToMinutes(other.startTime) < end &&
        start < timeToMinutes(other.endTime),
    );
    if (clash) {
      throw AppException.unprocessable(
        "SCHEDULE_OVERLAP",
        `Block ${index + 1} overlaps another block on the same day`,
      );
    }
    seen.push({ dayOfWeek: block.dayOfWeek, startTime: block.startTime, endTime: block.endTime });

    for (const [breakIndex, item] of (block.breaks ?? []).entries()) {
      if (!isTimeString(item.startTime) || !isTimeString(item.endTime)) {
        throw AppException.unprocessable("TIME_INVALID", `Break ${breakIndex + 1} has an invalid time`);
      }
      const bStart = timeToMinutes(item.startTime);
      const bEnd = timeToMinutes(item.endTime);
      if (bEnd <= bStart) {
        throw AppException.unprocessable("TIME_RANGE_INVALID", `Break ${breakIndex + 1}: end time must be after start time`);
      }
      if (bStart < start || bEnd > end) {
        throw AppException.unprocessable("BREAK_OUTSIDE_BLOCK", `Break ${breakIndex + 1} must sit inside the working block`);
      }
    }
    return {
      dayOfWeek: block.dayOfWeek,
      startTime: block.startTime,
      endTime: block.endTime,
      slotMinutes: block.slotMinutes,
      isActive: block.isActive ?? true,
      breaks: block.breaks ?? [],
    };
  });
  return cleaned;
}

/** Row lock keeps two status changes or reschedules from racing on one row. */
async function lockAppointment(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id}::uuid FOR UPDATE`;
}

async function assertNoConflict(
  tx: Prisma.TransactionClient,
  input: {
    doctorId: string;
    dayStart: Date;
    dayEnd: Date;
    startTime: string;
    endTime: string;
    excludeId?: string;
  },
): Promise<void> {
  const clash = await tx.appointment.findFirst({
    where: {
      doctorId: input.doctorId,
      deletedAt: null,
      status: { in: ACTIVE_STATUSES },
      scheduledDate: { gte: input.dayStart, lt: input.dayEnd },
      ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      startTime: { lt: input.endTime },
      endTime: { gt: input.startTime },
    },
    select: { id: true },
  });
  if (clash) {
    throw AppException.conflict(
      "APPOINTMENT_CONFLICT",
      "This doctor already has an appointment at this time",
    );
  }
}

/**
 * Inserts one in-app notification for a user. Uses raw INSERT without
 * RETURNING because the actor cannot SELECT another user's notification row.
 */
async function notifyUser(
  tx: Prisma.TransactionClient,
  actor: AuthenticatedUser,
  recipientId: string,
  title: string,
  body: string,
  appointmentId: string,
): Promise<void> {
  if (recipientId === actor.id) return;
  const link = `/appointments/${appointmentId}`;
  await tx.$executeRaw`
    INSERT INTO notifications (id, user_id, title, body, category, link)
    VALUES (${randomUUID()}::uuid, ${recipientId}::uuid, ${title}, ${body}, 'APPOINTMENT'::notification_category, ${link})
  `;
}

function dateRangeWhere(input: { date?: string; from?: string; to?: string }): Prisma.AppointmentWhereInput {
  const timeZone = hospitalTimezone();
  const range: Prisma.AppointmentWhereInput = {};
  if (input.date) {
    if (!isDateString(input.date)) {
      throw AppException.unprocessable("DATE_INVALID", "The date is not valid");
    }
    const { dayStart, dayEnd } = zonedDayBounds(input.date, timeZone);
    range.scheduledDate = { gte: dayStart, lt: dayEnd };
  } else if (input.from || input.to) {
    const scheduledDate: Prisma.DateTimeFilter = {};
    if (input.from) {
      if (!isDateString(input.from)) throw AppException.unprocessable("DATE_INVALID", "The start date is not valid");
      scheduledDate.gte = zonedDayBounds(input.from, timeZone).dayStart;
    }
    if (input.to) {
      if (!isDateString(input.to)) throw AppException.unprocessable("DATE_INVALID", "The end date is not valid");
      scheduledDate.lt = zonedDayBounds(input.to, timeZone).dayEnd;
    }
    range.scheduledDate = scheduledDate;
  }
  return range;
}

function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatSlot(date: Date, time: string, timeZone: string): string {
  return `${localDateString(date, timeZone)} ${time}`;
}

function clean(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isConflictIndex(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }
  const target = error.meta?.target;
  const text = Array.isArray(target) ? target.map(String).join(",") : typeof target === "string" ? target : "";
  return text.includes("active_doctor_time") || text.includes("doctor_id");
}
