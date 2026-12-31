import { apiRequest } from "./http";

export type AdmissionTypeKey = "inpatient" | "outpatient";
export type AdmissionStatusKey = "active" | "discharged" | "cancelled";
export type MovementTypeKey = "admit" | "transfer" | "discharge";

export interface ApiAdmission {
  id: string;
  admissionNumber: string;
  patientId: string;
  departmentId: string;
  roomId: string | null;
  bedId: string | null;
  admissionType: "INPATIENT" | "OUTPATIENT";
  status: "ACTIVE" | "DISCHARGED" | "CANCELLED";
  diagnosis: string | null;
  notes: string | null;
  admittingDoctorId: string | null;
  admittedById: string;
  admissionDate: string;
  expectedDischargeDate: string | null;
  actualDischargeDate: string | null;
  dischargeSummary: string | null;
  dischargeNotes: string | null;
  patient: {
    id: string;
    medicalRecordNumber: string;
    firstName: string;
    lastName: string;
    phone: string;
    gender: string;
    dateOfBirth: string;
  };
  department: { id: string; code: string; name: string };
  room: { id: string; code: string; name: string; type: string; floor: string | null } | null;
  bed: { id: string; bedCode: string; status: string } | null;
  admittingDoctor: { id: string; fullName: string } | null;
  admittedBy: { id: string; fullName: string };
  movements?: ApiAdmissionMovement[];
}

export interface ApiAdmissionMovement {
  id: string;
  movementType: "ADMIT" | "TRANSFER" | "DISCHARGE";
  occurredAt: string;
  reason: string | null;
  notes: string | null;
  fromRoom: { id: string; code: string; name: string } | null;
  fromBed: { id: string; bedCode: string } | null;
  toRoom: { id: string; code: string; name: string } | null;
  toBed: { id: string; bedCode: string } | null;
  performedBy: { id: string; fullName: string };
}

export interface AdmissionView {
  id: string;
  admissionNumber: string;
  patientId: string;
  patient: ApiAdmission["patient"] & { fullName: string };
  departmentId: string;
  department: { id: string; code: string; name: string };
  room: { id: string; code: string; name: string; type: string; floor: string | null } | null;
  bed: { id: string; bedCode: string; status: string } | null;
  admissionType: AdmissionTypeKey;
  status: AdmissionStatusKey;
  diagnosis: string;
  notes: string;
  admittingDoctor: { id: string; fullName: string } | null;
  admittedBy: { id: string; fullName: string };
  admissionDate: string;
  expectedDischargeDate: string | null;
  actualDischargeDate: string | null;
  dischargeSummary: string;
  dischargeNotes: string;
  movements: ApiAdmissionMovement[];
}

export interface AdmissionList {
  items: AdmissionView[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdtOverview {
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  occupancyRate: number;
  activeAdmissions: number;
  inpatientAdmissions: number;
  outpatientAdmissions: number;
  departments: {
    departmentId: string;
    departmentName: string;
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
  }[];
}

export interface AvailableBed {
  id: string;
  bedCode: string;
  status: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  roomNumber: string;
  roomType: string;
  floor: string | null;
  departmentId: string;
  departmentName: string;
  capacity: number;
  occupiedBeds: number;
  ratePerDay: string;
  roomStatus: string;
}

export interface AdmissionListParams {
  status?: "ACTIVE" | "DISCHARGED" | "CANCELLED";
  departmentId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateAdmissionInput {
  patientId: string;
  departmentId: string;
  roomId?: string;
  bedId?: string;
  admissionType?: "INPATIENT" | "OUTPATIENT";
  admittingDoctorId?: string;
  diagnosis?: string;
  notes?: string;
  expectedDischargeDate?: string;
}

export interface TransferAdmissionInput {
  newBedId: string;
  reason?: string;
  notes?: string;
}

export interface DischargeAdmissionInput {
  dischargeSummary?: string;
  dischargeNotes?: string;
}

function queryString(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text.length > 0 ? `?${text}` : "";
}

const TYPE_VIEW: Record<ApiAdmission["admissionType"], AdmissionTypeKey> = {
  INPATIENT: "inpatient",
  OUTPATIENT: "outpatient",
};

const STATUS_VIEW: Record<ApiAdmission["status"], AdmissionStatusKey> = {
  ACTIVE: "active",
  DISCHARGED: "discharged",
  CANCELLED: "cancelled",
};

export function mapAdmission(admission: ApiAdmission): AdmissionView {
  return {
    id: admission.id,
    admissionNumber: admission.admissionNumber,
    patientId: admission.patientId,
    patient: {
      ...admission.patient,
      fullName: `${admission.patient.firstName} ${admission.patient.lastName}`,
    },
    departmentId: admission.departmentId,
    department: admission.department,
    room: admission.room,
    bed: admission.bed,
    admissionType: TYPE_VIEW[admission.admissionType] ?? "inpatient",
    status: STATUS_VIEW[admission.status] ?? "cancelled",
    diagnosis: admission.diagnosis ?? "",
    notes: admission.notes ?? "",
    admittingDoctor: admission.admittingDoctor,
    admittedBy: admission.admittedBy,
    admissionDate: admission.admissionDate,
    expectedDischargeDate: admission.expectedDischargeDate,
    actualDischargeDate: admission.actualDischargeDate,
    dischargeSummary: admission.dischargeSummary ?? "",
    dischargeNotes: admission.dischargeNotes ?? "",
    movements: admission.movements ?? [],
  };
}

export function getAdtOverview(): Promise<AdtOverview> {
  return apiRequest<AdtOverview>("/adt/overview");
}

export async function listAdmissions(params: AdmissionListParams = {}): Promise<AdmissionList> {
  const result = await apiRequest<{
    items: ApiAdmission[];
    total: number;
    page: number;
    pageSize: number;
  }>(
    `/adt/admissions${queryString({
      status: params.status,
      departmentId: params.departmentId,
      search: params.search,
      page: params.page,
      pageSize: params.pageSize,
    })}`,
  );
  return { ...result, items: result.items.map(mapAdmission) };
}

export async function getAdmission(id: string): Promise<AdmissionView> {
  const row = await apiRequest<ApiAdmission>(`/adt/admissions/${encodeURIComponent(id)}`);
  return mapAdmission(row);
}

export async function getPatientAdmissions(patientId: string): Promise<AdmissionView[]> {
  const rows = await apiRequest<ApiAdmission[]>(
    `/adt/patients/${encodeURIComponent(patientId)}/admissions`,
  );
  return rows.map(mapAdmission);
}

export function getAvailableBeds(params: { departmentId?: string; roomType?: string } = {}): Promise<AvailableBed[]> {
  return apiRequest<AvailableBed[]>(
    `/adt/available-beds${queryString({
      departmentId: params.departmentId,
      roomType: params.roomType,
    })}`,
  );
}

export async function admitPatient(input: CreateAdmissionInput): Promise<AdmissionView> {
  const row = await apiRequest<ApiAdmission>("/adt/admissions", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return mapAdmission(row);
}

export async function transferAdmission(id: string, input: TransferAdmissionInput): Promise<AdmissionView> {
  const row = await apiRequest<ApiAdmission>(`/adt/admissions/${encodeURIComponent(id)}/transfer`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return mapAdmission(row);
}

export async function dischargeAdmission(id: string, input: DischargeAdmissionInput): Promise<AdmissionView> {
  const row = await apiRequest<ApiAdmission>(`/adt/admissions/${encodeURIComponent(id)}/discharge`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return mapAdmission(row);
}
