import { apiRequest } from "./http";

export type ApiRadiologyStatus =
  | "ORDERED"
  | "SCHEDULED"
  | "PERFORMED"
  | "REPORT_PENDING"
  | "COMPLETED"
  | "CANCELLED";

export interface ApiRadiologyOrder {
  id: string;
  orderNumber: string;
  patientId: string;
  orderedById: string;
  reportedById: string | null;
  studyName: string;
  modality: string | null;
  bodyPart: string | null;
  priority: "ROUTINE" | "URGENT" | "EMERGENCY";
  status: ApiRadiologyStatus;
  clinicalNotes: string | null;
  scheduledAt: string | null;
  performedAt: string | null;
  findings: string | null;
  impression: string | null;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
  patient: {
    id: string;
    medicalRecordNumber: string;
    firstName: string;
    lastName: string;
    phone: string;
    gender: string;
    dateOfBirth: string;
  };
  orderedBy: { id: string; fullName: string };
  reportedBy: { id: string; fullName: string } | null;
}

export interface RadiologyOrderView extends ApiRadiologyOrder {
  patientName: string;
  statusKey: string;
}

export function mapRadiologyOrder(row: ApiRadiologyOrder): RadiologyOrderView {
  return {
    ...row,
    patientName: `${row.patient.firstName} ${row.patient.lastName}`,
    statusKey: row.status.toLowerCase(),
  };
}

function qs(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") q.set(k, String(v));
  }
  const text = q.toString();
  return text ? `?${text}` : "";
}

export async function listRadiologyOrders(
  params: { status?: ApiRadiologyStatus; search?: string; page?: number; pageSize?: number } = {},
) {
  const result = await apiRequest<{ items: ApiRadiologyOrder[]; total: number; page: number; pageSize: number }>(
    `/radiology-orders${qs({ ...params })}`,
  );
  return { ...result, items: result.items.map(mapRadiologyOrder) };
}

export async function getRadiologyOrder(id: string): Promise<RadiologyOrderView> {
  return mapRadiologyOrder(await apiRequest<ApiRadiologyOrder>(`/radiology-orders/${encodeURIComponent(id)}`));
}

export async function createRadiologyOrder(input: {
  patientId: string;
  studyName: string;
  modality?: string;
  bodyPart?: string;
  priority?: "ROUTINE" | "URGENT" | "EMERGENCY";
  clinicalNotes?: string;
}): Promise<RadiologyOrderView> {
  return mapRadiologyOrder(
    await apiRequest<ApiRadiologyOrder>("/radiology-orders", { method: "POST", body: JSON.stringify(input) }),
  );
}

export async function scheduleRadiologyOrder(id: string, scheduledAt: string): Promise<RadiologyOrderView> {
  return mapRadiologyOrder(
    await apiRequest<ApiRadiologyOrder>(`/radiology-orders/${encodeURIComponent(id)}/schedule`, {
      method: "PATCH",
      body: JSON.stringify({ scheduledAt }),
    }),
  );
}

export async function performRadiologyOrder(id: string): Promise<RadiologyOrderView> {
  return mapRadiologyOrder(
    await apiRequest<ApiRadiologyOrder>(`/radiology-orders/${encodeURIComponent(id)}/perform`, { method: "PATCH" }),
  );
}

export async function reportRadiologyOrder(
  id: string,
  input: { findings: string; impression?: string },
): Promise<RadiologyOrderView> {
  return mapRadiologyOrder(
    await apiRequest<ApiRadiologyOrder>(`/radiology-orders/${encodeURIComponent(id)}/report`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  );
}

export async function cancelRadiologyOrder(id: string, reason?: string): Promise<RadiologyOrderView> {
  return mapRadiologyOrder(
    await apiRequest<ApiRadiologyOrder>(`/radiology-orders/${encodeURIComponent(id)}/cancel`, {
      method: "PATCH",
      body: JSON.stringify({ reason }),
    }),
  );
}
