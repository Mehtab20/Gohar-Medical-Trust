import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { AppException } from "../../common/errors/app.exception";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AuditService } from "../audit/audit.service";

const SETTINGS_KEY = "hospital.settings";

export interface HospitalSettings {
  hospitalName: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  currency: string;
  taxPercent: number;
  appointmentSlotMinutes: number;
  lowStockThreshold: number;
  invoicePrefix: string;
}

const DEFAULT_SETTINGS: HospitalSettings = {
  hospitalName: "Gohar Hospital & Trust",
  tagline: "Compassionate care for Buner, 24/7",
  phone: "",
  email: "",
  address: "",
  currency: "PKR",
  taxPercent: 0,
  appointmentSlotMinutes: 30,
  lowStockThreshold: 10,
  invoicePrefix: "INV",
};

function toSettings(value: unknown): HospitalSettings {
  const source = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const text = (key: keyof HospitalSettings, fallback: string) =>
    typeof source[key] === "string" ? (source[key] as string) : fallback;
  const number = (key: keyof HospitalSettings, fallback: number) =>
    typeof source[key] === "number" && Number.isFinite(source[key]) ? (source[key] as number) : fallback;
  return {
    hospitalName: text("hospitalName", DEFAULT_SETTINGS.hospitalName),
    tagline: text("tagline", DEFAULT_SETTINGS.tagline),
    phone: text("phone", DEFAULT_SETTINGS.phone),
    email: text("email", DEFAULT_SETTINGS.email),
    address: text("address", DEFAULT_SETTINGS.address),
    currency: text("currency", DEFAULT_SETTINGS.currency),
    taxPercent: number("taxPercent", DEFAULT_SETTINGS.taxPercent),
    appointmentSlotMinutes: number("appointmentSlotMinutes", DEFAULT_SETTINGS.appointmentSlotMinutes),
    lowStockThreshold: number("lowStockThreshold", DEFAULT_SETTINGS.lowStockThreshold),
    invoicePrefix: text("invoicePrefix", DEFAULT_SETTINGS.invoicePrefix),
  };
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(actor: AuthenticatedUser): Promise<HospitalSettings | null> {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const row = await tx.systemSetting.findUnique({ where: { key: SETTINGS_KEY } });
      return row ? toSettings(row.value) : null;
    });
  }

  async ensure(actor: AuthenticatedUser): Promise<HospitalSettings> {
    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const existing = await tx.systemSetting.findUnique({ where: { key: SETTINGS_KEY } });
      if (existing) return toSettings(existing.value);
      const row = await tx.systemSetting.create({
        data: {
          key: SETTINGS_KEY,
          value: DEFAULT_SETTINGS as unknown as Prisma.InputJsonValue,
          description: "Hospital identity and default settings",
          updatedById: actor.id,
        },
      });
      await this.audit.record(
        {
          actor,
          action: "settings.create",
          resourceType: "settings",
          resourceId: SETTINGS_KEY,
          after: toSettings(row.value),
        },
        tx,
      );
      return toSettings(row.value);
    });
  }

  async update(actor: AuthenticatedUser, input: HospitalSettings): Promise<HospitalSettings> {
    if (!input.hospitalName.trim()) {
      throw AppException.unprocessable("SETTINGS_INVALID", "Hospital name is required");
    }
    if (input.taxPercent < 0 || input.taxPercent > 100) {
      throw AppException.unprocessable("SETTINGS_INVALID", "Tax must be between 0 and 100");
    }
    if (input.appointmentSlotMinutes < 5) {
      throw AppException.unprocessable("SETTINGS_INVALID", "Slot length must be at least 5 minutes");
    }

    const clean: HospitalSettings = {
      hospitalName: input.hospitalName.trim(),
      tagline: input.tagline.trim(),
      phone: input.phone.trim(),
      email: input.email.trim(),
      address: input.address.trim(),
      currency: input.currency.trim() || "PKR",
      taxPercent: Number(input.taxPercent),
      appointmentSlotMinutes: Number(input.appointmentSlotMinutes),
      lowStockThreshold: Math.max(0, Number(input.lowStockThreshold)),
      invoicePrefix: input.invoicePrefix.trim() || "INV",
    };

    return this.prisma.withRlsContext(actor.id, async (tx) => {
      const before = await tx.systemSetting.findUnique({ where: { key: SETTINGS_KEY } });
      const row = await tx.systemSetting.upsert({
        where: { key: SETTINGS_KEY },
        update: {
          value: clean as unknown as Prisma.InputJsonValue,
          updatedById: actor.id,
        },
        create: {
          key: SETTINGS_KEY,
          value: clean as unknown as Prisma.InputJsonValue,
          description: "Hospital identity and default settings",
          updatedById: actor.id,
        },
      });
      await this.audit.record(
        {
          actor,
          action: before ? "settings.update" : "settings.create",
          resourceType: "settings",
          resourceId: SETTINGS_KEY,
          before: before ? toSettings(before.value) : undefined,
          after: clean,
        },
        tx,
      );
      return toSettings(row.value);
    });
  }
}
