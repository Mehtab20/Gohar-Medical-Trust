import { apiRequest } from "./http";

export type ApiAppointmentStatus =
  | "REQUESTED"
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "CHECKED_IN"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW"
  | "RESCHEDULED";
export type ApiAppointmentType = "CHECKUP" | "FOLLOWUP" | "EMERGENCY" | "SURGERY" | "CONSULTATION";
export type ApiAppointmentPriority = "ROUTINE" | "URGENT" | "EMERGENCY";
export type ApiAppointmentSource = "RECEPTION" | "PHONE" | "ONLINE" | "WALK_IN" | "REFERRAL" | "OTHER";

export type AppointmentStatusKey =
  | "requested"
  | "pending_confirmation"
  | "confirmed"
  | "checked_in"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show"
  | "rescheduled";
export type AppointmentTypeKey = "checkup" | "followup" | "emergency" | "surgery" | "consultation";
export type AppointmentPriorityKey = "routine" | "urgent" | "emergency";
export type AppointmentSourceKey = "reception" | "phone" | "online" | "walk_in" | "referral" | "other";

export interface ApiAppointmentLog {
  id: string;
  status: ApiAppointmentStatus;
  reason: string | null;
  createdAt: string;
  changedBy: { id: string; fullName: string };
}

export interface ApiAppointmentAuditEvent {
  id: string;
  action: string;
  actorEmail: string | null;
  createdAt: string;
  metadata?: Record<string, unknown> | null;
}

export interface ApiAppointment {
  id: string;
  patientId: string;
  doctorId: string;
  departmentId: string;
  appointmentType: ApiAppointmentType;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  duration: number;
  status: ApiAppointmentStatus;
  priority: ApiAppointmentPriority;
  bookingSource?: ApiAppointmentSource;
  reason: string;
  notes: string | null;
  cancellationReason?: string | null;
  rescheduleCount?: number;
  checkedInAt: string | null;
  createdAt: string;
  updatedAt: string;
  patient: {
    id: string;
    medicalRecordNumber: string;
    firstName: string;
    lastName: string;
    phone: string;
    email: string | null;
    gender: string;
    dateOfBirth: string;
  };
  doctor: { id: string; fullName: string; staffNumber: string | null };
  department: { id: string; code: string; name: string };
  createdBy?: { id: string; fullName: string } | null;
  updatedBy?: { id: string; fullName: string } | null;
  logs?: ApiAppointmentLog[];
  auditEvents?: ApiAppointmentAuditEvent[];
}

export interface AppointmentLogView {
  id: string;
  status: AppointmentStatusKey;
  statusLabel: string;
  reason: string;
  createdAt: string;
  changedBy: { id: string; fullName: string };
}

export interface AppointmentAuditView {
  id: string;
  action: string;
  actorEmail: string | null;
  createdAt: string;
}

export interface AppointmentView {
  id: string;
  patientId: string;
  patient: ApiAppointment["patient"] & { fullName: string };
  doctorId: string;
  doctor: ApiAppointment["doctor"];
  departmentId: string;
  department: ApiAppointment["department"];
  appointmentType: AppointmentTypeKey;
  scheduledDate: string;
  date: string;
  startTime: string;
  endTime: string;
  duration: number;
  status: AppointmentStatusKey;
  priority: AppointmentPriorityKey;
  bookingSource: AppointmentSourceKey;
  reason: string;
  notes: string;
  cancellationReason: string;
  rescheduleCount: number;
  checkedInAt: string | null;
  createdAt: string;
  createdBy: { id: string; fullName: string } | null;
  updatedBy: { id: string; fullName: string } | null;
  logs: AppointmentLogView[];
  auditEvents: AppointmentAuditView[];
}

export interface AppointmentList {
  items: AppointmentView[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AppointmentOverview {
  today: string;
  total: number;
  todayTotal: number;
  todayRequested: number;
  todayPending: number;
  todayScheduled: number;
  todayConfirmed: number;
  todayCheckedIn: number;
  todayInProgress: number;
  todayCompleted: number;
  todayCancelled: number;
  todayNoShow: number;
  todayRescheduled: number;
  pendingRequests: number;
  confirmed: number;
  completed: number;
  cancelled: number;
  noShow: number;
  upcoming: number;
  weekTotal: number;
}

export interface AppointmentOptions {
  doctors: {
    id: string;
    fullName: string;
    staffNumber: string | null;
    departmentId: string | null;
    departmentName: string | null;
  }[];
  departments: { id: string; code: string; name: string }[];
}

export interface AppointmentListParams {
  date?: string;
  from?: string;
  to?: string;
  doctorId?: string;
  patientId?: string;
  departmentId?: string;
  status?: ApiAppointmentStatus;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateAppointmentInput {
  patientId: string;
  doctorId: string;
  departmentId: string;
  appointmentType?: ApiAppointmentType;
  scheduledDate: string;
  startTime: string;
  endTime?: string;
  duration?: number;
  priority?: ApiAppointmentPriority;
  bookingSource?: ApiAppointmentSource;
  reason: string;
  notes?: string;
}

export interface UpdateAppointmentInput {
  doctorId?: string;
  departmentId?: string;
  appointmentType?: ApiAppointmentType;
  scheduledDate?: string;
  startTime?: string;
  endTime?: string;
  duration?: number;
  priority?: ApiAppointmentPriority;
  bookingSource?: ApiAppointmentSource;
  reason?: string;
  notes?: string;
}

export interface RescheduleInput {
  doctorId?: string;
  departmentId?: string;
  scheduledDate?: string;
  startTime?: string;
  endTime?: string;
  duration?: number;
  reason?: string;
}

export interface ScheduleBreak {
  id?: string;
  startTime: string;
  endTime: string;
  label?: string | null;
}

export interface ScheduleBlock {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  isActive?: boolean;
  breaks: ScheduleBreak[];
}

export interface TimeOffEntry {
  id: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  reason: string | null;
}

export interface DoctorScheduleView {
  doctorId: string;
  doctorName: string;
  schedules: ScheduleBlock[];
  timeOff: TimeOffEntry[];
}

const STATUS_VIEW: Record<ApiAppointmentStatus, AppointmentStatusKey> = {
  REQUESTED: "requested",
  PENDING_CONFIRMATION: "pending_confirmation",
  CONFIRMED: "confirmed",
  CHECKED_IN: "checked_in",
  IN_PROGRESS: "in_progress",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
  NO_SHOW: "no_show",
  RESCHEDULED: "rescheduled",
};

const TYPE_VIEW: Record<ApiAppointmentType, AppointmentTypeKey> = {
  CHECKUP: "checkup",
  FOLLOWUP: "followup",
  EMERGENCY: "emergency",
  SURGERY: "surgery",
  CONSULTATION: "consultation",
};

const PRIORITY_VIEW: Record<ApiAppointmentPriority, AppointmentPriorityKey> = {
  ROUTINE: "routine",
  URGENT: "urgent",
  EMERGENCY: "emergency",
};

const SOURCE_VIEW: Record<ApiAppointmentSource, AppointmentSourceKey> = {
  RECEPTION: "reception",
  PHONE: "phone",
  ONLINE: "online",
  WALK_IN: "walk_in",
  REFERRAL: "referral",
  OTHER: "other",
};

export const APPOINTMENT_TYPE_LABELS: Record<AppointmentTypeKey, string> = {
  checkup: "Checkup",
  followup: "Follow-up",
  emergency: "Emergency",
  surgery: "Surgery",
  consultation: "Consultation",
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatusKey, string> = {
  requested: "Requested",
  pending_confirmation: "Pending confirmation",
  confirmed: "Confirmed",
  checked_in: "Checked in",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
  rescheduled: "Rescheduled",
};

export const APPOINTMENT_SOURCE_LABELS: Record<AppointmentSourceKey, string> = {
  reception: "Reception",
  phone: "Phone",
  online: "Online",
  walk_in: "Walk-in",
  referral: "Referral",
  other: "Other",
};

export const APPOINTMENT_PRIORITY_LABELS: Record<AppointmentPriorityKey, string> = {
  routine: "Routine",
  urgent: "Urgent",
  emergency: "Emergency",
};

export const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type AppointmentActionKey =
  | "confirm"
  | "check_in"
  | "start"
  | "complete"
  | "no_show"
  | "reschedule"
  | "cancel";

export interface AppointmentAction {
  key: AppointmentActionKey;
  label: string;
  status?: AppointmentStatusKey;
  permission: string;
}

const ACTIONS: AppointmentAction[] = [
  { key: "confirm", label: "Confirm", status: "confirmed", permission: "appointments.confirm" },
  { key: "check_in", label: "Check in", status: "checked_in", permission: "appointments.checkin" },
  { key: "start", label: "Start consultation", status: "in_progress", permission: "appointments.update" },
  { key: "complete", label: "Complete", status: "completed", permission: "appointments.complete" },
  { key: "no_show", label: "Mark no-show", status: "no_show", permission: "appointments.update" },
  { key: "reschedule", label: "Reschedule", permission: "appointments.reschedule" },
  { key: "cancel", label: "Cancel", status: "cancelled", permission: "appointments.cancel" },
];

/** Actions that the workflow allows from a status and the user has permission for. */
export function availableAppointmentActions(
  status: AppointmentStatusKey,
  permissions: readonly string[],
): AppointmentAction[] {
  const allowed = new Set<string>();
  switch (status) {
    case "requested":
      ["confirm", "reschedule", "cancel"].forEach((key) => allowed.add(key));
      break;
    case "pending_confirmation":
      ["confirm", "reschedule", "cancel"].forEach((key) => allowed.add(key));
      break;
    case "confirmed":
      ["check_in", "start", "no_show", "reschedule", "cancel"].forEach((key) => allowed.add(key));
      break;
    case "rescheduled":
      ["confirm", "check_in", "no_show", "reschedule", "cancel"].forEach((key) => allowed.add(key));
      break;
    case "checked_in":
      ["start", "no_show", "cancel"].forEach((key) => allowed.add(key));
      break;
    case "in_progress":
      ["complete", "cancel"].forEach((key) => allowed.add(key));
      break;
    default:
      break;
  }
  return ACTIONS.filter((action) => allowed.has(action.key) && permissions.includes(action.permission));
}

export interface BookingDraft {
  patientId: string;
  departmentId: string;
  doctorId: string;
  scheduledDate: string;
  startTime: string;
  appointmentType: ApiAppointmentType;
  priority: ApiAppointmentPriority;
  bookingSource: ApiAppointmentSource;
  reason: string;
}

/** Client-side validation. The API repeats every rule on the server. */
export function validateBookingDraft(draft: BookingDraft, today: string): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!draft.patientId) errors.patientId = "Select a patient";
  if (!draft.departmentId) errors.departmentId = "Select a department";
  if (!draft.doctorId) errors.doctorId = "Select a doctor";
  if (!draft.scheduledDate) errors.scheduledDate = "Choose a date";
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.scheduledDate)) {
    errors.scheduledDate = "Use the YYYY-MM-DD date form";
  } else if (draft.scheduledDate < today) {
    errors.scheduledDate = "Choose today or a later date";
  }
  if (!draft.startTime) errors.startTime = "Select an available time slot";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.startTime) && draft.startTime) {
    errors.startTime = "The time is not valid";
  }
  const reason = draft.reason.trim();
  if (reason.length < 2) errors.reason = "Give a short reason for the visit";
  else if (reason.length > 500) errors.reason = "Keep the reason under 500 characters";
  return errors;
}

export function mapAppointment(api: ApiAppointment): AppointmentView {
  return {
    id: api.id,
    patientId: api.patientId,
    patient: {
      ...api.patient,
      fullName: `${api.patient.firstName} ${api.patient.lastName}`,
    },
    doctorId: api.doctorId,
    doctor: api.doctor,
    departmentId: api.departmentId,
    department: api.department,
    appointmentType: TYPE_VIEW[api.appointmentType] ?? "checkup",
    scheduledDate: api.scheduledDate,
    // The calendar date is resolved on the server in the hospital timezone and
    // stored as midnight UTC, so the ISO date part is the clinic date.
    date: api.scheduledDate.slice(0, 10),
    startTime: api.startTime,
    endTime: api.endTime,
    duration: api.duration,
    status: STATUS_VIEW[api.status] ?? "pending_confirmation",
    priority: PRIORITY_VIEW[api.priority] ?? "routine",
    bookingSource: SOURCE_VIEW[api.bookingSource ?? "RECEPTION"] ?? "reception",
    reason: api.reason,
    notes: api.notes ?? "",
    cancellationReason: api.cancellationReason ?? "",
    rescheduleCount: api.rescheduleCount ?? 0,
    checkedInAt: api.checkedInAt,
    createdAt: api.createdAt,
    createdBy: api.createdBy ?? null,
    updatedBy: api.updatedBy ?? null,
    logs: (api.logs ?? []).map((log) => {
      const key = STATUS_VIEW[log.status] ?? "pending_confirmation";
      return {
        id: log.id,
        status: key,
        statusLabel: APPOINTMENT_STATUS_LABELS[key],
        reason: log.reason ?? "",
        createdAt: log.createdAt,
        changedBy: log.changedBy,
      };
    }),
    auditEvents: (api.auditEvents ?? []).map((event) => ({
      id: event.id,
      action: event.action,
      actorEmail: event.actorEmail,
      createdAt: event.createdAt,
    })),
  };
}

/** Local calendar date in YYYY-MM-DD form. */
export function toDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseDateInput(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

export function addDaysInput(value: string, days: number): string {
  const date = parseDateInput(value);
  date.setDate(date.getDate() + days);
  return toDateInput(date);
}

export type CalendarView = "day" | "week" | "month";

/** Date range to request for the selected calendar view. */
export function getCalendarRange(view: CalendarView, anchor: string): { from: string; to: string } {
  const date = parseDateInput(anchor);
  if (view === "day") return { from: anchor, to: anchor };
  if (view === "week") {
    const start = new Date(date);
    start.setDate(start.getDate() - start.getDay());
    const from = toDateInput(start);
    return { from, to: addDaysInput(from, 6) };
  }
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return { from: toDateInput(first), to: toDateInput(last) };
}

/** Groups appointments by their clinic date for the day, week and month views. */
export function groupAppointmentsByDate(items: AppointmentView[]): Map<string, AppointmentView[]> {
  const grouped = new Map<string, AppointmentView[]>();
  for (const item of items) {
    const list = grouped.get(item.date) ?? [];
    list.push(item);
    grouped.set(item.date, list);
  }
  for (const list of grouped.values()) {
    list.sort((a, b) => a.startTime.localeCompare(b.startTime));
  }
  return grouped;
}

/**
 * Calendar days to draw for a month view: whole weeks starting on Sunday,
 * including the adjacent-month days needed to fill the grid.
 */
export function getMonthGridDays(anchor: string): string[] {
  const date = parseDateInput(anchor);
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const start = new Date(first);
  start.setDate(start.getDate() - start.getDay());
  const days: string[] = [];
  for (let index = 0; index < 42; index += 1) {
    days.push(addDaysInput(toDateInput(start), index));
  }
  return days;
}

function queryString(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text.length > 0 ? `?${text}` : "";
}

export async function listAppointments(
  params: AppointmentListParams = {},
): Promise<AppointmentList> {
  const result = await apiRequest<{
    items: ApiAppointment[];
    total: number;
    page: number;
    pageSize: number;
  }>(
    `/appointments${queryString({
      date: params.date,
      from: params.from,
      to: params.to,
      doctorId: params.doctorId,
      patientId: params.patientId,
      departmentId: params.departmentId,
      status: params.status,
      search: params.search,
      page: params.page,
      pageSize: params.pageSize,
    })}`,
  );
  return { ...result, items: result.items.map(mapAppointment) };
}

export async function getCalendarAppointments(params: {
  from: string;
  to: string;
  doctorId?: string;
  departmentId?: string;
}): Promise<AppointmentView[]> {
  const result = await apiRequest<{ items: ApiAppointment[] }>(
    `/appointments/calendar${queryString({
      from: params.from,
      to: params.to,
      doctorId: params.doctorId,
      departmentId: params.departmentId,
    })}`,
  );
  return result.items.map(mapAppointment);
}

export async function getAppointment(id: string): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}`);
  return mapAppointment(row);
}

export async function getPatientAppointments(patientId: string): Promise<AppointmentView[]> {
  const rows = await apiRequest<ApiAppointment[]>(
    `/appointments/patients/${encodeURIComponent(patientId)}`,
  );
  return rows.map(mapAppointment);
}

export function getAppointmentOverview(): Promise<AppointmentOverview> {
  return apiRequest<AppointmentOverview>("/appointments/overview");
}

export function getAppointmentOptions(): Promise<AppointmentOptions> {
  return apiRequest<AppointmentOptions>("/appointments/options");
}

export function getAvailableSlots(doctorId: string, date: string): Promise<string[]> {
  return apiRequest<string[]>(
    `/appointments/available-slots${queryString({ doctorId, date })}`,
  );
}

export async function createAppointment(input: CreateAppointmentInput): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>("/appointments", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return mapAppointment(row);
}

export async function updateAppointment(
  id: string,
  input: UpdateAppointmentInput,
): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return mapAppointment(row);
}

export async function rescheduleAppointment(
  id: string,
  input: RescheduleInput,
): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}/reschedule`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return mapAppointment(row);
}

export async function updateAppointmentStatus(
  id: string,
  input: { status: ApiAppointmentStatus; reason?: string },
): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return mapAppointment(row);
}

export async function confirmAppointment(id: string, reason?: string): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}/confirm`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
  return mapAppointment(row);
}

export async function cancelAppointment(
  id: string,
  input: { reason?: string } = {},
): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}/cancel`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return mapAppointment(row);
}

export async function checkInAppointment(id: string): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}/check-in`, {
    method: "POST",
  });
  return mapAppointment(row);
}

export async function startAppointment(id: string): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}/start`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  return mapAppointment(row);
}

export async function completeAppointment(id: string, reason?: string): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}/complete`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
  return mapAppointment(row);
}

export async function noShowAppointment(id: string, reason?: string): Promise<AppointmentView> {
  const row = await apiRequest<ApiAppointment>(`/appointments/${encodeURIComponent(id)}/no-show`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
  return mapAppointment(row);
}

// ── Doctor schedules ────────────────────────────────────────────────────────

export function getDoctorSchedule(doctorId: string): Promise<DoctorScheduleView> {
  return apiRequest<DoctorScheduleView>(
    `/appointments/schedules${queryString({ doctorId })}`,
  );
}

export function setDoctorSchedule(
  doctorId: string,
  blocks: Omit<ScheduleBlock, "id">[],
): Promise<{ doctorId: string; schedules: ScheduleBlock[] }> {
  return apiRequest(`/appointments/schedules/${encodeURIComponent(doctorId)}`, {
    method: "PUT",
    body: JSON.stringify({ blocks }),
  });
}

export function addDoctorTimeOff(
  doctorId: string,
  input: { date: string; startTime?: string; endTime?: string; reason?: string },
): Promise<TimeOffEntry> {
  return apiRequest(`/appointments/schedules/${encodeURIComponent(doctorId)}/time-off`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function removeDoctorTimeOff(timeOffId: string): Promise<{ id: string; deleted: boolean }> {
  return apiRequest(`/appointments/time-off/${encodeURIComponent(timeOffId)}`, {
    method: "DELETE",
  });
}
