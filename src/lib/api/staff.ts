import { apiRequest } from "./http";

export type ApiStaffStatus = "ACTIVE" | "ON_LEAVE" | "INACTIVE";
export type ApiEmploymentType = "FULL_TIME" | "PART_TIME" | "CONTRACT" | "VISITING";
export type ApiShiftType = "MORNING" | "EVENING" | "NIGHT" | "ROTATING";

export interface ApiStaffProfile {
  id: string;
  userId: string | null;
  staffNumber: string;
  fullName: string;
  designation: string;
  departmentId: string | null;
  email: string | null;
  phone: string | null;
  employmentType: ApiEmploymentType;
  shiftPreference: ApiShiftType;
  joinDate: string;
  licenseNumber: string | null;
  status: ApiStaffStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  department: { id: string; code: string; name: string } | null;
}

export interface StaffOptions {
  staff: {
    id: string;
    fullName: string;
    staffNumber: string;
    designation: string;
    departmentId: string | null;
    status: ApiStaffStatus;
  }[];
  departments: { id: string; code: string; name: string }[];
}

function qs(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") q.set(k, String(v));
  }
  const text = q.toString();
  return text ? `?${text}` : "";
}

export function listStaff(
  params: { search?: string; departmentId?: string; status?: ApiStaffStatus; page?: number; pageSize?: number } = {},
) {
  return apiRequest<{ items: ApiStaffProfile[]; total: number; page: number; pageSize: number }>(
    `/staff${qs({ ...params })}`,
  );
}

export function getStaff(id: string): Promise<ApiStaffProfile> {
  return apiRequest<ApiStaffProfile>(`/staff/${encodeURIComponent(id)}`);
}

export function getStaffOptions(): Promise<StaffOptions> {
  return apiRequest<StaffOptions>("/staff/options");
}

export interface StaffInput {
  staffNumber?: string;
  fullName: string;
  designation: string;
  departmentId?: string;
  email?: string;
  phone?: string;
  employmentType?: ApiEmploymentType;
  shiftPreference?: ApiShiftType;
  joinDate?: string;
  licenseNumber?: string;
  status?: ApiStaffStatus;
  notes?: string;
  userId?: string;
}

export function createStaff(input: StaffInput): Promise<ApiStaffProfile> {
  return apiRequest<ApiStaffProfile>("/staff", { method: "POST", body: JSON.stringify(input) });
}

export function updateStaff(id: string, input: Partial<StaffInput>): Promise<ApiStaffProfile> {
  return apiRequest<ApiStaffProfile>(`/staff/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
