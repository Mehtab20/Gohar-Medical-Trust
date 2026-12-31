import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { AppException } from "./errors/app.exception";

/** YYYY-MM-DD → UTC midnight date. */
export function parseDateOnly(value: string, field = "date"): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw AppException.unprocessable("DATE_INVALID", `The ${field} is not valid`);
  }
  return date;
}

/** ISO date-time or date string → Date. */
export function parseDateTime(value: string, field = "date"): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw AppException.unprocessable("DATE_INVALID", `The ${field} is not valid`);
  }
  return date;
}

export function clean(value: string | undefined | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function makeNumber(prefix: string): string {
  const year = new Date().getUTCFullYear();
  return `${prefix}-${year}-${randomInt(10_000, 100_000)}`;
}

export function timeToMinutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  if (hour === undefined || minute === undefined || Number.isNaN(hour) || Number.isNaN(minute)) {
    throw AppException.unprocessable("TIME_INVALID", "The time is not valid");
  }
  return hour * 60 + minute;
}

export function uniqueTarget(error: unknown): string {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return "";
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) return target.map(String).join(",");
  return typeof target === "string" ? target : "";
}

/** Maps a Decimal or number to a two-decimal string for API responses. */
export function money(value: Prisma.Decimal | number | null | undefined): string {
  if (value === null || value === undefined) return "0.00";
  return new Prisma.Decimal(value).toFixed(2);
}
