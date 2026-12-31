import { apiRequest } from "./http";

export type ApiGender = "MALE" | "FEMALE" | "OTHER";
export type ApiPatientStatus = "ACTIVE" | "INACTIVE" | "DECEASED";

/** One patient row as the REST API returns it. */
export interface ApiPatient {
  id: string;
  medicalRecordNumber: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: ApiGender;
  bloodGroup: string | null;
  phone: string;
  email: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressZipCode: string | null;
  addressCountry: string | null;
  emergencyName: string | null;
  emergencyRelationship: string | null;
  emergencyPhone: string | null;
  insuranceProvider: string | null;
  insurancePolicyNumber: string | null;
  allergies: string[];
  chronicConditions: string[];
  notes: string | null;
  registrationDate: string;
  status: ApiPatientStatus;
  /** Convex id of the old row, when this patient came from the prototype. */
  legacyConvexId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PatientList {
  items: ApiPatient[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreatePatientInput {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: ApiGender;
  bloodGroup?: string;
  phone: string;
  email?: string;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
  };
  emergencyContact?: { name: string; relationship: string; phone: string };
  insuranceProvider?: string;
  insurancePolicyNumber?: string;
  allergies?: string[];
  chronicConditions?: string[];
  notes?: string;
}

export type UpdatePatientInput = Partial<CreatePatientInput>;

export interface ListPatientsParams {
  search?: string;
  status?: ApiPatientStatus;
  page?: number;
  pageSize?: number;
}

/** A patient row that the screens can show with the design they already use. */
export interface PatientView {
  _id: string;
  id: string;
  medicalRecordNumber: string;
  firstName: string;
  lastName: string;
  fullName: string;
  dateOfBirth: string;
  gender: "male" | "female" | "other";
  bloodGroup: string;
  phone: string;
  email: string;
  address: {
    street: string;
    city: string;
    state: string;
    zipCode: string;
    country: string;
  };
  emergencyContact: { name: string; relationship: string; phone: string };
  insuranceProvider: string;
  insurancePolicyNumber: string;
  allergies: string[];
  chronicConditions: string[];
  notes: string;
  registrationDate: string;
  status: "active" | "inactive" | "deceased";
  legacyConvexId: string | null;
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

const GENDER_VIEW: Record<ApiGender, "male" | "female" | "other"> = {
  MALE: "male",
  FEMALE: "female",
  OTHER: "other",
};

const STATUS_VIEW: Record<ApiPatientStatus, "active" | "inactive" | "deceased"> = {
  ACTIVE: "active",
  INACTIVE: "inactive",
  DECEASED: "deceased",
};

/** API row → the shape the patient screens already use. */
export function mapPatient(patient: ApiPatient): PatientView {
  return {
    _id: patient.id,
    id: patient.id,
    medicalRecordNumber: patient.medicalRecordNumber,
    firstName: patient.firstName,
    lastName: patient.lastName,
    fullName: `${patient.firstName} ${patient.lastName}`,
    dateOfBirth: patient.dateOfBirth.slice(0, 10),
    gender: GENDER_VIEW[patient.gender] ?? "other",
    bloodGroup: patient.bloodGroup ?? "",
    phone: patient.phone,
    email: patient.email ?? "",
    address: {
      street: patient.addressStreet ?? "",
      city: patient.addressCity ?? "",
      state: patient.addressState ?? "",
      zipCode: patient.addressZipCode ?? "",
      country: patient.addressCountry ?? "",
    },
    emergencyContact: {
      name: patient.emergencyName ?? "",
      relationship: patient.emergencyRelationship ?? "",
      phone: patient.emergencyPhone ?? "",
    },
    insuranceProvider: patient.insuranceProvider ?? "",
    insurancePolicyNumber: patient.insurancePolicyNumber ?? "",
    allergies: patient.allergies,
    chronicConditions: patient.chronicConditions,
    notes: patient.notes ?? "",
    registrationDate: patient.registrationDate,
    status: STATUS_VIEW[patient.status] ?? "inactive",
    legacyConvexId: patient.legacyConvexId,
  };
}

export async function listPatients(params: ListPatientsParams = {}): Promise<PatientList> {
  return apiRequest<PatientList>(
    `/patients${queryString({
      search: params.search,
      status: params.status,
      page: params.page,
      pageSize: params.pageSize,
    })}`,
  );
}

export function getPatient(id: string): Promise<ApiPatient> {
  return apiRequest<ApiPatient>(`/patients/${encodeURIComponent(id)}`);
}

export function createPatient(input: CreatePatientInput): Promise<ApiPatient> {
  return apiRequest<ApiPatient>("/patients", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updatePatient(id: string, input: UpdatePatientInput): Promise<ApiPatient> {
  return apiRequest<ApiPatient>(`/patients/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function setPatientStatus(id: string, status: ApiPatientStatus): Promise<ApiPatient> {
  return apiRequest<ApiPatient>(`/patients/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

/** Soft delete. The record stays for clinical and legal history. */
export function archivePatient(id: string): Promise<void> {
  return apiRequest<void>(`/patients/${encodeURIComponent(id)}`, { method: "DELETE" });
}
