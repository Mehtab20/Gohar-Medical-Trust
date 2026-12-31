import { apiRequest } from "./http";

export type ApiLabStatus = "ORDERED" | "SAMPLE_COLLECTED" | "IN_ANALYSIS" | "COMPLETED" | "CANCELLED";
export type ApiLabPriority = "ROUTINE" | "URGENT" | "EMERGENCY";

export interface ApiLabOrder {
  id: string;
  orderNumber: string;
  patientId: string;
  orderedById: string;
  verifiedById: string | null;
  testName: string;
  specimenType: string | null;
  priority: ApiLabPriority;
  status: ApiLabStatus;
  clinicalNotes: string | null;
  resultValue: string | null;
  referenceRange: string | null;
  resultNotes: string | null;
  collectedAt: string | null;
  completedAt: string | null;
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
  verifiedBy: { id: string; fullName: string } | null;
}

export interface LabOrderView extends ApiLabOrder {
  patientName: string;
  statusKey: string;
}

export const LAB_STATUS_LABELS: Record<ApiLabStatus, string> = {
  ORDERED: "Ordered",
  SAMPLE_COLLECTED: "Sample collected",
  IN_ANALYSIS: "In analysis",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function mapLabOrder(row: ApiLabOrder): LabOrderView {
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

export async function listLabOrders(params: { status?: ApiLabStatus; search?: string; page?: number; pageSize?: number } = {}) {
  const result = await apiRequest<{ items: ApiLabOrder[]; total: number; page: number; pageSize: number }>(
    `/lab-orders${qs({ ...params })}`,
  );
  return { ...result, items: result.items.map(mapLabOrder) };
}

export async function getLabOrder(id: string): Promise<LabOrderView> {
  return mapLabOrder(await apiRequest<ApiLabOrder>(`/lab-orders/${encodeURIComponent(id)}`));
}

export async function createLabOrder(input: {
  patientId: string;
  testName: string;
  specimenType?: string;
  priority?: ApiLabPriority;
  clinicalNotes?: string;
}): Promise<LabOrderView> {
  return mapLabOrder(
    await apiRequest<ApiLabOrder>("/lab-orders", { method: "POST", body: JSON.stringify(input) }),
  );
}

export async function collectLabSample(id: string): Promise<LabOrderView> {
  return mapLabOrder(
    await apiRequest<ApiLabOrder>(`/lab-orders/${encodeURIComponent(id)}/collect`, { method: "PATCH" }),
  );
}

export async function enterLabResult(
  id: string,
  input: { resultValue: string; referenceRange?: string; resultNotes?: string },
): Promise<LabOrderView> {
  return mapLabOrder(
    await apiRequest<ApiLabOrder>(`/lab-orders/${encodeURIComponent(id)}/result`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  );
}

export async function verifyLabResult(id: string): Promise<LabOrderView> {
  return mapLabOrder(
    await apiRequest<ApiLabOrder>(`/lab-orders/${encodeURIComponent(id)}/verify`, { method: "PATCH" }),
  );
}

export async function cancelLabOrder(id: string, reason?: string): Promise<LabOrderView> {
  return mapLabOrder(
    await apiRequest<ApiLabOrder>(`/lab-orders/${encodeURIComponent(id)}/cancel`, {
      method: "PATCH",
      body: JSON.stringify({ reason }),
    }),
  );
}
