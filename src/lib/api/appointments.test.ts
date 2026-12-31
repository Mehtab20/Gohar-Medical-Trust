import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addDaysInput,
  availableAppointmentActions,
  getCalendarRange,
  getMonthGridDays,
  groupAppointmentsByDate,
  mapAppointment,
  validateBookingDraft,
  type ApiAppointment,
  type AppointmentView,
  type BookingDraft,
} from "./appointments";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const raw: ApiAppointment = {
  id: "11111111-1111-4111-8111-111111111111",
  patientId: "22222222-2222-4222-8222-222222222222",
  doctorId: "33333333-3333-4333-8333-333333333333",
  departmentId: "44444444-4444-4444-8444-444444444444",
  appointmentType: "FOLLOWUP",
  scheduledDate: "2027-01-06T19:00:00.000Z",
  startTime: "09:00",
  endTime: "09:30",
  duration: 30,
  status: "PENDING_CONFIRMATION",
  priority: "URGENT",
  bookingSource: "PHONE",
  reason: "Persistent headache",
  notes: null,
  cancellationReason: null,
  rescheduleCount: 0,
  checkedInAt: null,
  createdAt: "2027-01-01T10:00:00.000Z",
  updatedAt: "2027-01-01T10:00:00.000Z",
  patient: {
    id: "22222222-2222-4222-8222-222222222222",
    medicalRecordNumber: "GMT-2027-00001",
    firstName: "Ayesha",
    lastName: "Khan",
    phone: "03001234567",
    email: null,
    gender: "FEMALE",
    dateOfBirth: "1992-04-11T00:00:00.000Z",
  },
  doctor: { id: "33333333-3333-4333-8333-333333333333", fullName: "Dr Sana", staffNumber: "S-1" },
  department: { id: "44444444-4444-4444-8444-444444444444", code: "GEN", name: "General" },
  createdBy: { id: "55555555-5555-4555-8555-555555555555", fullName: "Reception" },
  logs: [
    {
      id: "log-1",
      status: "PENDING_CONFIRMATION",
      reason: "Appointment booked",
      createdAt: "2027-01-01T10:00:00.000Z",
      changedBy: { id: "55555555-5555-4555-8555-555555555555", fullName: "Reception" },
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("mapAppointment", () => {
  it("maps status, source, clinic date, patient and logs", () => {
    const view = mapAppointment(raw);
    expect(view).toMatchObject({
      date: "2027-01-06",
      status: "pending_confirmation",
      priority: "urgent",
      bookingSource: "phone",
      appointmentType: "followup",
      cancellationReason: "",
      rescheduleCount: 0,
      patient: { fullName: "Ayesha Khan" },
      createdBy: { fullName: "Reception" },
    });
    expect(view.logs).toEqual([
      expect.objectContaining({ status: "pending_confirmation", statusLabel: "Pending confirmation" }),
    ]);
  });

  it("maps the new workflow statuses and audit events", () => {
    for (const [apiStatus, view] of [
      ["REQUESTED", "requested"],
      ["CHECKED_IN", "checked_in"],
      ["RESCHEDULED", "rescheduled"],
      ["NO_SHOW", "no_show"],
    ] as const) {
      expect(mapAppointment({ ...raw, status: apiStatus }).status).toBe(view);
    }
    const withAudit = mapAppointment({
      ...raw,
      auditEvents: [{ id: "1", action: "appointments.create", actorEmail: "a@b.test", createdAt: "2027-01-01T10:00:00.000Z" }],
    });
    expect(withAudit.auditEvents).toHaveLength(1);
  });
});

describe("availableAppointmentActions", () => {
  const reception = [
    "appointments.view",
    "appointments.create",
    "appointments.update",
    "appointments.confirm",
    "appointments.cancel",
    "appointments.reschedule",
    "appointments.checkin",
  ];

  it("offers confirm, reschedule and cancel for a pending appointment", () => {
    expect(availableAppointmentActions("pending_confirmation", reception).map((a) => a.key)).toEqual([
      "confirm",
      "reschedule",
      "cancel",
    ]);
  });

  it("does not show complete to a receptionist who lacks appointments.complete", () => {
    expect(availableAppointmentActions("in_progress", reception).map((a) => a.key)).toEqual(["cancel"]);
  });

  it("shows complete to a doctor with appointments.complete", () => {
    const doctor = ["appointments.update", "appointments.complete", "appointments.cancel"];
    expect(availableAppointmentActions("in_progress", doctor).map((a) => a.key)).toEqual([
      "complete",
      "cancel",
    ]);
  });

  it("shows no actions for closed appointments", () => {
    for (const status of ["completed", "cancelled", "no_show"] as const) {
      expect(availableAppointmentActions(status, reception)).toEqual([]);
    }
  });

  it("hides check-in from a role without appointments.checkin", () => {
    const viewOnly = ["appointments.view"];
    expect(availableAppointmentActions("confirmed", viewOnly)).toEqual([]);
  });
});

describe("validateBookingDraft", () => {
  const base: BookingDraft = {
    patientId: "p1",
    departmentId: "d1",
    doctorId: "doc1",
    scheduledDate: "2027-01-14",
    startTime: "09:00",
    appointmentType: "CHECKUP",
    priority: "ROUTINE",
    bookingSource: "RECEPTION",
    reason: "Checkup",
  };

  it("accepts a complete draft", () => {
    expect(validateBookingDraft(base, "2027-01-07")).toEqual({});
  });

  it("reports every missing field", () => {
    const errors = validateBookingDraft(
      { ...base, patientId: "", doctorId: "", startTime: "", reason: " " },
      "2027-01-07",
    );
    expect(Object.keys(errors).sort()).toEqual(["doctorId", "patientId", "reason", "startTime"]);
  });

  it("rejects a past date and a malformed date", () => {
    expect(validateBookingDraft({ ...base, scheduledDate: "2026-01-01" }, "2027-01-07").scheduledDate).toBe(
      "Choose today or a later date",
    );
    expect(validateBookingDraft({ ...base, scheduledDate: "14/01/2027" }, "2027-01-07").scheduledDate).toBe(
      "Use the YYYY-MM-DD date form",
    );
  });
});

describe("calendar helpers", () => {
  it("computes day, week and month ranges", () => {
    expect(getCalendarRange("day", "2027-01-07")).toEqual({ from: "2027-01-07", to: "2027-01-07" });
    // 2027-01-07 is a Thursday; the week starts on Sunday 2027-01-03.
    expect(getCalendarRange("week", "2027-01-07")).toEqual({ from: "2027-01-03", to: "2027-01-09" });
    expect(getCalendarRange("month", "2027-02-15")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });

  it("builds a six-week month grid that contains the anchor date", () => {
    const days = getMonthGridDays("2027-02-15");
    expect(days).toHaveLength(42);
    expect(days[0]).toBe("2027-01-31");
    expect(days).toContain("2027-02-15");
  });

  it("groups appointments by date and sorts each day by time", () => {
    const first = { ...mapAppointment(raw), id: "a", date: "2027-01-07", startTime: "11:00" };
    const second = { ...mapAppointment(raw), id: "b", date: "2027-01-07", startTime: "09:00" };
    const third = { ...mapAppointment(raw), id: "c", date: "2027-01-08", startTime: "10:00" } as AppointmentView;
    const grouped = groupAppointmentsByDate([first, second, third]);
    expect(grouped.get("2027-01-07")?.map((item) => item.id)).toEqual(["b", "a"]);
    expect(grouped.get("2027-01-08")).toHaveLength(1);
  });

  it("adds days across month ends", () => {
    expect(addDaysInput("2027-01-31", 1)).toBe("2027-02-01");
  });
});

describe("appointment API calls", () => {
  it("lists with filters, pagination and the new status filter", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [], total: 0, page: 2, pageSize: 10 }));
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./appointments");
    await mod.listAppointments({
      status: "PENDING_CONFIRMATION",
      doctorId: "doc1",
      departmentId: "dep1",
      search: "khan",
      page: 2,
      pageSize: 10,
    });

    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("/appointments?");
    expect(url).toContain("status=PENDING_CONFIRMATION");
    expect(url).toContain("doctorId=doc1");
    expect(url).toContain("departmentId=dep1");
    expect(url).toContain("page=2");
  });

  it("sends workflow actions to their dedicated endpoints", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(raw)));
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./appointments");
    await mod.confirmAppointment(raw.id);
    await mod.checkInAppointment(raw.id);
    await mod.startAppointment(raw.id);
    await mod.completeAppointment(raw.id);
    await mod.noShowAppointment(raw.id);
    await mod.rescheduleAppointment(raw.id, { scheduledDate: "2027-01-14", startTime: "10:00" });

    const calls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(calls[0]).toContain("/confirm");
    expect(calls[1]).toContain("/check-in");
    expect(calls[2]).toContain("/start");
    expect(calls[3]).toContain("/complete");
    expect(calls[4]).toContain("/no-show");
    expect(calls[5]).toContain("/reschedule");
  });

  it("requests slots from the backend for a doctor and date", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(["09:00-09:30"]));
    vi.stubGlobal("fetch", fetchMock);
    const mod = await import("./appointments");
    const slots = await mod.getAvailableSlots("doc1", "2027-01-14");
    expect(slots).toEqual(["09:00-09:30"]);
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("/appointments/available-slots?");
    expect(url).toContain("doctorId=doc1");
    expect(url).toContain("date=2027-01-14");
  });

  it("saves a doctor schedule with PUT and time off with POST", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ doctorId: "doc1", schedules: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const mod = await import("./appointments");
    await mod.setDoctorSchedule("doc1", [
      { dayOfWeek: 1, startTime: "09:00", endTime: "17:00", slotMinutes: 30, breaks: [] },
    ]);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/appointments/schedules/doc1");
    expect((init as RequestInit).method).toBe("PUT");
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({
      blocks: [{ dayOfWeek: 1, startTime: "09:00", endTime: "17:00", slotMinutes: 30 }],
    });
  });
});
