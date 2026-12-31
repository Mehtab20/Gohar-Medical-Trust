import { apiRequest } from "./http";

export type ApiShiftType = "MORNING" | "EVENING" | "NIGHT" | "ROTATING";
export type ApiLeaveStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface ApiSchedule {
  id: string;
  staffId: string;
  shiftDate: string;
  shift: ApiShiftType;
  startTime: string;
  endTime: string;
  notes: string | null;
  staff: { id: string; fullName: string; staffNumber: string; designation: string };
}

export interface ApiLeave {
  id: string;
  staffId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string | null;
  status: ApiLeaveStatus;
  createdAt: string;
  staff: { id: string; fullName: string; staffNumber: string; designation: string };
}

function qs(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") q.set(k, String(v));
  }
  const text = q.toString();
  return text ? `?${text}` : "";
}

export function listSchedules(params: { from?: string; to?: string; staffId?: string } = {}): Promise<ApiSchedule[]> {
  return apiRequest<ApiSchedule[]>(`/hr/schedules${qs({ ...params })}`);
}

export function createSchedule(input: {
  staffId: string;
  shiftDate: string;
  shift: ApiShiftType;
  startTime: string;
  endTime: string;
  notes?: string;
}): Promise<ApiSchedule> {
  return apiRequest<ApiSchedule>("/hr/schedules", { method: "POST", body: JSON.stringify(input) });
}

export function deleteSchedule(id: string): Promise<void> {
  return apiRequest<void>(`/hr/schedules/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function listLeaves(params: { status?: ApiLeaveStatus } = {}): Promise<ApiLeave[]> {
  return apiRequest<ApiLeave[]>(`/hr/leaves${qs({ ...params })}`);
}

export function createLeave(input: {
  staffId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason?: string;
}): Promise<ApiLeave> {
  return apiRequest<ApiLeave>("/hr/leaves", { method: "POST", body: JSON.stringify(input) });
}

export function updateLeaveStatus(id: string, status: ApiLeaveStatus): Promise<ApiLeave> {
  return apiRequest<ApiLeave>(`/hr/leaves/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}
