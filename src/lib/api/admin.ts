import { apiRequest } from "./http";

export interface AdminOverview {
  users: number;
  activeUsers: number;
  staff: number | null;
  departments: number;
  rooms: number;
  beds: number;
  byRole: { role: string; count: number }[];
}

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

/** Counts and role split for the admin overview hub. */
export function getAdminOverview(): Promise<AdminOverview> {
  return apiRequest<AdminOverview>("/admin/overview");
}

/** Current hospital settings, or null when no settings record exists yet. */
export function getSettings(): Promise<HospitalSettings | null> {
  return apiRequest<HospitalSettings | null>("/settings");
}

/** Create the default settings record and return it. */
export function ensureDefaultSettings(): Promise<HospitalSettings> {
  return apiRequest<HospitalSettings>("/settings/ensure", { method: "POST" });
}

/** Create or replace hospital settings. */
export function updateSettings(input: HospitalSettings): Promise<HospitalSettings> {
  return apiRequest<HospitalSettings>("/settings", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}
