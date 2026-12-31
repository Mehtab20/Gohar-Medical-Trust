import { apiRequest } from "./http";

export type ApiPrescriptionStatus = "PENDING" | "DISPENSED" | "CANCELLED";

export interface ApiPrescriptionItem {
  id: string;
  medicationName: string;
  dosage: string;
  frequency: string;
  duration: string | null;
  quantity: number;
  instructions: string | null;
}

export interface ApiPrescription {
  id: string;
  prescriptionNumber: string;
  patientId: string;
  prescribedById: string;
  dispensedById: string | null;
  status: ApiPrescriptionStatus;
  notes: string | null;
  dispensedAt: string | null;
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
  prescribedBy: { id: string; fullName: string };
  dispensedBy: { id: string; fullName: string } | null;
  items: ApiPrescriptionItem[];
}

export interface PrescriptionView extends ApiPrescription {
  patientName: string;
  statusKey: string;
}

export function mapPrescription(row: ApiPrescription): PrescriptionView {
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

export async function listPrescriptions(
  params: { status?: ApiPrescriptionStatus; search?: string; page?: number; pageSize?: number } = {},
) {
  const result = await apiRequest<{ items: ApiPrescription[]; total: number; page: number; pageSize: number }>(
    `/prescriptions${qs({ ...params })}`,
  );
  return { ...result, items: result.items.map(mapPrescription) };
}

export async function getPrescription(id: string): Promise<PrescriptionView> {
  return mapPrescription(await apiRequest<ApiPrescription>(`/prescriptions/${encodeURIComponent(id)}`));
}

export interface PrescriptionItemInput {
  medicationName: string;
  dosage: string;
  frequency: string;
  duration?: string;
  quantity: number;
  instructions?: string;
}

export async function createPrescription(input: {
  patientId: string;
  prescribedById?: string;
  notes?: string;
  items: PrescriptionItemInput[];
}): Promise<PrescriptionView> {
  return mapPrescription(
    await apiRequest<ApiPrescription>("/prescriptions", { method: "POST", body: JSON.stringify(input) }),
  );
}

export async function dispensePrescription(id: string): Promise<PrescriptionView> {
  return mapPrescription(
    await apiRequest<ApiPrescription>(`/prescriptions/${encodeURIComponent(id)}/dispense`, { method: "PATCH" }),
  );
}

export async function cancelPrescription(id: string, reason?: string): Promise<PrescriptionView> {
  return mapPrescription(
    await apiRequest<ApiPrescription>(`/prescriptions/${encodeURIComponent(id)}/cancel`, {
      method: "PATCH",
      body: JSON.stringify({ reason }),
    }),
  );
}
