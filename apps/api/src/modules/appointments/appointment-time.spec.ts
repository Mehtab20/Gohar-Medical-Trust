import {
  addDays,
  computeAvailableSlots,
  localDateString,
  localMinutes,
  validateAgainstSchedule,
  weekdayOfDate,
  zonedDayBounds,
  zonedToUtc,
} from "./appointment-time";

const KARACHI = "Asia/Karachi";
// 2027-01-07 is a Thursday (weekday 4).
const DATE = "2027-01-07";
const THURSDAY = weekdayOfDate(DATE);
const NOW = new Date("2027-01-06T10:00:00.000Z");

describe("hospital timezone helpers", () => {
  it("computes UTC bounds for a Karachi calendar day", () => {
    const { dayStart, dayEnd } = zonedDayBounds(DATE, KARACHI);
    expect(dayStart.toISOString()).toBe("2027-01-06T19:00:00.000Z");
    expect(dayEnd.toISOString()).toBe("2027-01-07T19:00:00.000Z");
  });

  it("handles month and leap-year boundaries", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("reads the local date and minutes of an instant", () => {
    // 20:00 UTC on 6 January is 01:00 on 7 January in Karachi (UTC+5).
    const instant = new Date("2027-01-06T20:00:00.000Z");
    expect(localDateString(instant, KARACHI)).toBe("2027-01-07");
    expect(localMinutes(instant, KARACHI)).toBe(60);
  });

  it("converts a local time to UTC", () => {
    expect(zonedToUtc(DATE, "09:00", KARACHI).toISOString()).toBe("2027-01-07T04:00:00.000Z");
  });
});

describe("computeAvailableSlots", () => {
  const baseSchedule = {
    dayOfWeek: THURSDAY,
    startTime: "09:00",
    endTime: "11:00",
    slotMinutes: 30,
    breaks: [{ startTime: "09:30", endTime: "10:00" }],
  };

  it("returns slots from the configured blocks, minus breaks, time off and bookings", () => {
    const slots = computeAvailableSlots({
      date: DATE,
      timeZone: KARACHI,
      now: NOW,
      schedules: [baseSchedule],
      timeOff: [],
      booked: [{ startTime: "10:30", endTime: "11:00" }],
    });
    expect(slots).toEqual(["09:00-09:30", "10:00-10:30"]);
  });

  it("returns no slots when the doctor has no schedule for that weekday", () => {
    const slots = computeAvailableSlots({
      date: DATE,
      timeZone: KARACHI,
      now: NOW,
      schedules: [{ ...baseSchedule, dayOfWeek: (THURSDAY + 1) % 7 }],
      timeOff: [],
      booked: [],
    });
    expect(slots).toEqual([]);
  });

  it("blocks a whole day or a partial window with time off", () => {
    const fullDay = computeAvailableSlots({
      date: DATE,
      timeZone: KARACHI,
      now: NOW,
      schedules: [baseSchedule],
      timeOff: [{ date: DATE, startTime: null, endTime: null }],
      booked: [],
    });
    expect(fullDay).toEqual([]);

    const partial = computeAvailableSlots({
      date: DATE,
      timeZone: KARACHI,
      now: NOW,
      schedules: [{ ...baseSchedule, breaks: [] }],
      timeOff: [{ date: DATE, startTime: "10:00", endTime: "10:30" }],
      booked: [],
    });
    expect(partial).toEqual(["09:00-09:30", "09:30-10:00", "10:30-11:00"]);
  });

  it("respects different slot lengths per doctor", () => {
    const slots = computeAvailableSlots({
      date: DATE,
      timeZone: KARACHI,
      now: NOW,
      schedules: [
        { dayOfWeek: THURSDAY, startTime: "14:00", endTime: "15:00", slotMinutes: 20, breaks: [] },
      ],
      timeOff: [],
      booked: [],
    });
    expect(slots).toEqual(["14:00-14:20", "14:20-14:40", "14:40-15:00"]);
  });

  it("hides slots that already ended on the current local day", () => {
    // 12:00 in Karachi on DATE.
    const now = new Date("2027-01-07T07:00:00.000Z");
    const slots = computeAvailableSlots({
      date: DATE,
      timeZone: KARACHI,
      now,
      schedules: [
        { dayOfWeek: THURSDAY, startTime: "11:00", endTime: "13:00", slotMinutes: 30, breaks: [] },
      ],
      timeOff: [],
      booked: [],
    });
    expect(slots).toEqual(["12:00-12:30", "12:30-13:00"]);
  });
});

describe("validateAgainstSchedule", () => {
  const schedule = {
    dayOfWeek: THURSDAY,
    startTime: "09:00",
    endTime: "17:00",
    slotMinutes: 30,
    breaks: [{ startTime: "13:00", endTime: "14:00" }],
  };

  it("accepts an aligned slot inside working hours", () => {
    const result = validateAgainstSchedule({
      date: DATE,
      startTime: "09:30",
      endTime: "10:00",
      schedules: [schedule],
      timeOff: [],
    });
    expect(result).toEqual({
      ok: true,
      result: { startTime: "09:30", endTime: "10:00", duration: 30, slotMinutes: 30 },
    });
  });

  it("rejects a day with no configured schedule", () => {
    const result = validateAgainstSchedule({
      date: DATE,
      startTime: "09:00",
      endTime: "09:30",
      schedules: [],
      timeOff: [],
    });
    expect(result).toMatchObject({ ok: false, code: "SCHEDULE_NOT_CONFIGURED" });
  });

  it("rejects a time outside working hours", () => {
    const result = validateAgainstSchedule({
      date: DATE,
      startTime: "18:00",
      endTime: "18:30",
      schedules: [schedule],
      timeOff: [],
    });
    expect(result).toMatchObject({ ok: false, code: "OUTSIDE_SCHEDULE" });
  });

  it("rejects a slot inside a break", () => {
    const result = validateAgainstSchedule({
      date: DATE,
      startTime: "13:00",
      endTime: "13:30",
      schedules: [schedule],
      timeOff: [],
    });
    expect(result).toMatchObject({ ok: false, code: "BREAK_CONFLICT" });
  });

  it("rejects a slot during time off", () => {
    const result = validateAgainstSchedule({
      date: DATE,
      startTime: "10:00",
      endTime: "10:30",
      schedules: [schedule],
      timeOff: [{ date: DATE, startTime: "09:00", endTime: "11:00" }],
    });
    expect(result).toMatchObject({ ok: false, code: "DOCTOR_TIME_OFF" });
  });

  it("rejects a start time that does not line up with the slot length", () => {
    const result = validateAgainstSchedule({
      date: DATE,
      startTime: "09:15",
      endTime: "09:45",
      schedules: [schedule],
      timeOff: [],
    });
    expect(result).toMatchObject({ ok: false, code: "SLOT_ALIGNMENT_INVALID" });
  });

  it("rejects an inverted or too long range", () => {
    expect(
      validateAgainstSchedule({
        date: DATE,
        startTime: "10:00",
        endTime: "09:30",
        schedules: [schedule],
        timeOff: [],
      }),
    ).toMatchObject({ ok: false, code: "TIME_RANGE_INVALID" });

    expect(
      validateAgainstSchedule({
        date: DATE,
        startTime: "09:00",
        endTime: "18:00",
        schedules: [{ ...schedule, breaks: [] }],
        timeOff: [],
      }),
    ).toMatchObject({ ok: false, code: "DURATION_INVALID" });
  });
});
