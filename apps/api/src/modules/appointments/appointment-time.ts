/**
 * Time helpers for the appointments module. Dates are `YYYY-MM-DD` strings and
 * times are `HH:MM` 24-hour strings. Day boundaries are resolved in the
 * hospital timezone (env HOSPITAL_TIMEZONE, default Asia/Karachi) so a clinic
 * day stays the same for every server.
 */

export const DEFAULT_HOSPITAL_TIMEZONE = "Asia/Karachi";

export function hospitalTimezone(): string {
  const value = process.env.HOSPITAL_TIMEZONE?.trim();
  if (!value) return DEFAULT_HOSPITAL_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return value;
  } catch {
    return DEFAULT_HOSPITAL_TIMEZONE;
  }
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isTimeString(value: string): boolean {
  return TIME_PATTERN.test(value);
}

function tzOffsetMs(instantMs: number, timeZone: string): number {
  const date = new Date(instantMs);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/** Converts a hospital-local date and time to a UTC instant. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  if (!year || !month || !day || hour === undefined || minute === undefined) {
    throw new Error(`Invalid date/time: ${date} ${time}`);
  }
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset = tzOffsetMs(guess, timeZone);
  const corrected = guess - offset;
  // A DST boundary can move the offset; refine once.
  const refinedOffset = tzOffsetMs(corrected, timeZone);
  return new Date(guess - refinedOffset);
}

export function addDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** UTC bounds of one hospital-local calendar day. */
export function zonedDayBounds(date: string, timeZone: string): { dayStart: Date; dayEnd: Date } {
  if (!isDateString(date)) {
    throw new Error(`Invalid date: ${date}`);
  }
  return {
    dayStart: zonedToUtc(date, "00:00", timeZone),
    dayEnd: zonedToUtc(addDays(date, 1), "00:00", timeZone),
  };
}

/** Hospital-local calendar date of an instant. */
export function localDateString(instant: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(instant);
}

/** Minutes since local midnight for an instant. */
export function localMinutes(instant: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  });
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  return Number(parts.hour) * 60 + Number(parts.minute);
}

/** 0 = Sunday … 6 = Saturday for a calendar date. */
export function weekdayOfDate(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

export function timeToMinutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  if (hour === undefined || minute === undefined || Number.isNaN(hour) || Number.isNaN(minute)) {
    throw new Error(`Invalid time: ${value}`);
  }
  return hour * 60 + minute;
}

export function minutesToTime(total: number): string {
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export interface ScheduleBlock {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  isActive?: boolean;
  breaks?: Array<{ startTime: string; endTime: string }>;
}

export interface TimeOffWindow {
  date: string;
  startTime: string | null;
  endTime: string | null;
}

export interface BookedRange {
  startTime: string;
  endTime: string;
}

export interface SlotContext {
  date: string;
  timeZone: string;
  now: Date;
  schedules: ScheduleBlock[];
  timeOff: TimeOffWindow[];
  booked: BookedRange[];
}

interface Range {
  start: number;
  end: number;
}

function blocksOverlap(a: Range, b: Range): boolean {
  return a.start < b.end && b.start < a.end;
}

function dayRanges(booked: BookedRange[]): Range[] {
  return booked.map((row) => ({
    start: timeToMinutes(row.startTime),
    end: timeToMinutes(row.endTime),
  }));
}

function timeOffRanges(timeOff: TimeOffWindow[], date: string): Range[] {
  return timeOff
    .filter((row) => row.date === date)
    .map((row) =>
      row.startTime && row.endTime
        ? { start: timeToMinutes(row.startTime), end: timeToMinutes(row.endTime) }
        : { start: 0, end: 24 * 60 },
    );
}

/**
 * Free slots for one hospital-local date, derived only from the doctor's
 * configured working blocks, breaks, time off and existing bookings.
 */
export function computeAvailableSlots(context: SlotContext): string[] {
  const weekday = weekdayOfDate(context.date);
  const blocks = context.schedules.filter(
    (block) => block.dayOfWeek === weekday && block.isActive !== false,
  );
  if (blocks.length === 0) return [];

  const booked = dayRanges(context.booked);
  const off = timeOffRanges(context.timeOff, context.date);
  const isToday = localDateString(context.now, context.timeZone) === context.date;
  const nowMinutes = localMinutes(context.now, context.timeZone);

  const slots: string[] = [];
  const seen = new Set<string>();
  for (const block of blocks) {
    const step = block.slotMinutes;
    const blockStart = timeToMinutes(block.startTime);
    const blockEnd = timeToMinutes(block.endTime);
    const breaks = (block.breaks ?? []).map((row) => ({
      start: timeToMinutes(row.startTime),
      end: timeToMinutes(row.endTime),
    }));

    for (let start = blockStart; start + step <= blockEnd; start += step) {
      const end = start + step;
      const slot: Range = { start, end };
      if (isToday && end <= nowMinutes) continue;
      if (breaks.some((row) => blocksOverlap(row, slot))) continue;
      if (off.some((row) => blocksOverlap(row, slot))) continue;
      if (booked.some((row) => blocksOverlap(row, slot))) continue;
      const label = `${minutesToTime(start)}-${minutesToTime(end)}`;
      if (seen.has(label)) continue;
      seen.add(label);
      slots.push(label);
    }
  }
  return slots.sort();
}

export interface ScheduleValidationResult {
  startTime: string;
  endTime: string;
  duration: number;
  slotMinutes: number;
}

/**
 * Checks a requested start/end against the doctor's configured schedule.
 * Returns a stable machine error code when the slot is not allowed.
 */
export function validateAgainstSchedule(input: {
  date: string;
  startTime: string;
  endTime: string;
  schedules: ScheduleBlock[];
  timeOff: TimeOffWindow[];
}): { ok: true; result: ScheduleValidationResult } | { ok: false; code: string; message: string } {
  const weekday = weekdayOfDate(input.date);
  const blocks = input.schedules.filter(
    (block) => block.dayOfWeek === weekday && block.isActive !== false,
  );
  if (blocks.length === 0) {
    return {
      ok: false,
      code: "SCHEDULE_NOT_CONFIGURED",
      message: "This doctor has no working hours configured for that day",
    };
  }

  const start = timeToMinutes(input.startTime);
  const end = timeToMinutes(input.endTime);
  if (end <= start) {
    return { ok: false, code: "TIME_RANGE_INVALID", message: "The end time must be after the start time" };
  }
  const duration = end - start;
  if (duration < 5 || duration > 480) {
    return {
      ok: false,
      code: "DURATION_INVALID",
      message: "An appointment must last between 5 minutes and 8 hours",
    };
  }

  const off = timeOffRanges(input.timeOff, input.date);
  if (off.some((row) => blocksOverlap(row, { start, end }))) {
    return { ok: false, code: "DOCTOR_TIME_OFF", message: "The doctor is not available at this time" };
  }

  const block = blocks.find((candidate) => {
    const blockStart = timeToMinutes(candidate.startTime);
    const blockEnd = timeToMinutes(candidate.endTime);
    return start >= blockStart && end <= blockEnd;
  });
  if (!block) {
    return {
      ok: false,
      code: "OUTSIDE_SCHEDULE",
      message: "The selected time is outside the doctor's working hours",
    };
  }

  const breaks = (block.breaks ?? []).map((row) => ({
    start: timeToMinutes(row.startTime),
    end: timeToMinutes(row.endTime),
  }));
  if (breaks.some((row) => blocksOverlap(row, { start, end }))) {
    return {
      ok: false,
      code: "BREAK_CONFLICT",
      message: "The selected time overlaps a break period",
    };
  }

  const blockStart = timeToMinutes(block.startTime);
  if ((start - blockStart) % block.slotMinutes !== 0) {
    return {
      ok: false,
      code: "SLOT_ALIGNMENT_INVALID",
      message: `Start time must line up with the doctor's ${block.slotMinutes}-minute slots`,
    };
  }
  return {
    ok: true,
    result: {
      startTime: minutesToTime(start),
      endTime: minutesToTime(end),
      duration,
      slotMinutes: block.slotMinutes,
    },
  };
}
