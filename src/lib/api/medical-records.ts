import { apiRequest } from "./http";

export type ApiMedicalRecordType =
  | "CONSULTATION"
  | "ADMISSION_NOTE"
  | "DISCHARGE_SUMMARY"
  | "SURGERY"
  | "FOLLOWUP"
  | "LAB_REPORT"
  | "IMAGING_REPORT"
  | "PROGRESS_NOTE";

export interface ApiMedicalRecord {
  id: string;
  patientId: string;
  doctorId: string;
  recordType: ApiMedicalRecordType;
  diagnosis: string | null;
  symptoms: string[];
  vitals: Record<string, unknown> | null;
  notes: string;
  treatmentPlan: string | null;
  followUpDate: string | null;
  isConfidential: boolean;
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
  doctor: { id: string; fullName: string; staffNumber: string | null };
}

export interface MedicalRecordView extends ApiMedicalRecord {
  patientName: string;
  recordTypeLabel: string;
}

export const RECORD_TYPE_LABELS: Record<ApiMedicalRecordType, string> = {
  CONSULTATION: "Consultation",
  ADMISSION_NOTE: "Admission Note",
  DISCHARGE_SUMMARY: "Discharge Summary",
  SURGERY: "Surgery Report",
  FOLLOWUP: "Follow-up",
  LAB_REPORT: "Lab Report",
  IMAGING_REPORT: "Imaging Report",
  PROGRESS_NOTE: "Progress Note",
};

export function mapMedicalRecord(row: ApiMedicalRecord): MedicalRecordView {
  return {
    ...row,
    patientName: `${row.patient.firstName} ${row.patient.lastName}`,
    recordTypeLabel: RECORD_TYPE_LABELS[row.recordType] ?? row.recordType,
  };
}

export interface ListMedicalRecordsParams {
  search?: string;
  patientId?: string;
  doctorId?: string;
  recordType?: ApiMedicalRecordType;
  page?: number;
  pageSize?: number;
}

function qs(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") q.set(k, String(v));
  }
  const text = q.toString();
  return text ? `?${text}` : "";
}

export async function listMedicalRecords(params: ListMedicalRecordsParams = {}) {
  const result = await apiRequest<{ items: ApiMedicalRecord[]; total: number; page: number; pageSize: number }>(
    `/medical-records${qs({ ...params })}`,
  );
  return { ...result, items: result.items.map(mapMedicalRecord) };
}

export async function getMedicalRecord(id: string): Promise<MedicalRecordView> {
  return mapMedicalRecord(await apiRequest<ApiMedicalRecord>(`/medical-records/${encodeURIComponent(id)}`));
}

export async function getPatientMedicalRecords(patientId: string): Promise<MedicalRecordView[]> {
  const rows = await apiRequest<ApiMedicalRecord[]>(
    `/medical-records/patients/${encodeURIComponent(patientId)}`,
  );
  return rows.map(mapMedicalRecord);
}

export interface CreateMedicalRecordInput {
  patientId: string;
  doctorId?: string;
  recordType?: ApiMedicalRecordType;
  diagnosis?: string;
  symptoms?: string[];
  vitals?: Record<string, unknown>;
  notes: string;
  treatmentPlan?: string;
  followUpDate?: string;
  isConfidential?: boolean;
}

export async function createMedicalRecord(input: CreateMedicalRecordInput): Promise<MedicalRecordView> {
  return mapMedicalRecord(
    await apiRequest<ApiMedicalRecord>("/medical-records", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  );
}

export async function updateMedicalRecord(
  id: string,
  input: Partial<Omit<CreateMedicalRecordInput, "patientId">>,
): Promise<MedicalRecordView> {
  return mapMedicalRecord(
    await apiRequest<ApiMedicalRecord>(`/medical-records/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  );
}
