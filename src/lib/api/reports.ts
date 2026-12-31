import { apiRequest } from "./http";

export interface ReportOverview {
  period: { from: string; to: string };
  patients: { total: number; new: number };
  appointments: { total: number; scheduled: number; confirmed: number; completed: number; cancelled: number; noShow: number };
  admissions: { active: number; inPeriod: number; inpatient: number; discharged: number };
  medicalRecords: { total: number };
  laboratory: { total: number; completed: number; pending: number };
  radiology: { total: number; completed: number; pending: number };
  prescriptions: { total: number; dispensed: number; pending: number };
  billing: { invoices: number; totalBilled: string; collected: string; outstanding: string };
  inventory: { items: number; lowStock: number; outOfStock: number; stockValue: string };
  staff: { total: number; active: number };
  departments: number;
}

export function getReportOverview(params: { from?: string; to?: string } = {}): Promise<ReportOverview> {
  const q = new URLSearchParams();
  if (params.from) q.set("from", params.from);
  if (params.to) q.set("to", params.to);
  const text = q.toString();
  return apiRequest<ReportOverview>(`/reports/overview${text ? `?${text}` : ""}`);
}
