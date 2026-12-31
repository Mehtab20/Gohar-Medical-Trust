import { apiRequest } from "./http";

/** Room type values in the API enum, with the label a hospital user reads. */
export const ROOM_TYPE_LABELS: Record<string, string> = {
  ward: "General Ward",
  private: "Private",
  icu: "ICU",
  nicu: "NICU",
  operation_theatre: "Operation Theatre",
  emergency: "Emergency",
  isolation: "Isolation",
  consultation: "Consultation",
  laboratory: "Laboratory",
  other: "Other",
};

export const ROOM_TYPES = Object.keys(ROOM_TYPE_LABELS);

export const ROOM_STATUSES = ["available", "occupied", "maintenance", "reserved"] as const;
export type RoomStatusKey = (typeof ROOM_STATUSES)[number];

export function roomTypeLabel(type: string): string {
  if (type.length === 0) return "";
  return ROOM_TYPE_LABELS[type.toLowerCase()] ?? type.toLowerCase().replace(/_/g, " ");
}

export function roomStatusKey(status: string): RoomStatusKey {
  const key = status.toLowerCase();
  return (ROOM_STATUSES as readonly string[]).includes(key) ? (key as RoomStatusKey) : "available";
}

interface RawDepartment {
  id: string;
  code: string;
  name: string;
  description: string | null;
  headOfDepartmentId: string | null;
  phone: string | null;
  location: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { rooms?: number; members?: number };
}

interface RawRoom {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  type: string;
  floor: string | null;
  capacity: number;
  occupiedBeds: number;
  dailyRate: string;
  status: string;
  isActive: boolean;
  department?: { id: string; code: string; name: string };
}

export interface ApiDepartment {
  id: string;
  code: string;
  name: string;
  description: string | null;
  headOfDepartmentId: string | null;
  phone: string | null;
  location: string | null;
  isActive: boolean;
  roomCount: number;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApiRoom {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  departmentName: string | null;
  type: string;
  floor: string | null;
  capacity: number;
  occupiedBeds: number;
  /** Decimal string, so no cent is lost in JSON. */
  dailyRate: string;
  status: RoomStatusKey;
  isActive: boolean;
}

export interface RoomList {
  items: ApiRoom[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RoomStats {
  total: number;
  available: number;
  occupied: number;
  maintenance: number;
  reserved: number;
  totalCapacity: number;
  occupiedBeds: number;
  occupancyRate: number;
}

export interface DepartmentInput {
  code: string;
  name: string;
  description?: string;
  phone?: string;
  location?: string;
  isActive?: boolean;
}

export interface RoomInput {
  code: string;
  name: string;
  departmentId: string;
  type?: string;
  floor?: string;
  capacity?: number;
  dailyRate?: number;
  status?: RoomStatusKey;
}

export function mapDepartment(raw: RawDepartment): ApiDepartment {
  return {
    id: raw.id,
    code: raw.code,
    name: raw.name,
    description: raw.description,
    headOfDepartmentId: raw.headOfDepartmentId,
    phone: raw.phone,
    location: raw.location,
    isActive: raw.isActive,
    roomCount: raw._count?.rooms ?? 0,
    memberCount: raw._count?.members ?? 0,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export function mapRoom(raw: RawRoom): ApiRoom {
  return {
    id: raw.id,
    code: raw.code,
    name: raw.name,
    departmentId: raw.departmentId,
    departmentName: raw.department?.name ?? null,
    type: raw.type.toLowerCase(),
    floor: raw.floor,
    capacity: raw.capacity,
    occupiedBeds: raw.occupiedBeds,
    dailyRate: typeof raw.dailyRate === "string" ? raw.dailyRate : String(raw.dailyRate),
    status: roomStatusKey(raw.status),
    isActive: raw.isActive,
  };
}

function queryString(params: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text.length > 0 ? `?${text}` : "";
}

export async function listDepartments(
  params: { includeInactive?: boolean; search?: string } = {},
): Promise<ApiDepartment[]> {
  const rows = await apiRequest<RawDepartment[]>(
    `/departments${queryString({
      includeInactive: params.includeInactive ? "true" : undefined,
      search: params.search,
    })}`,
  );
  return rows.map(mapDepartment);
}

export async function createDepartment(input: DepartmentInput): Promise<ApiDepartment> {
  const created = await apiRequest<RawDepartment>("/departments", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return mapDepartment(created);
}

export async function updateDepartment(
  id: string,
  input: Partial<DepartmentInput>,
): Promise<ApiDepartment> {
  const updated = await apiRequest<RawDepartment>(`/departments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return mapDepartment(updated);
}

export async function archiveDepartment(id: string): Promise<void> {
  await apiRequest<void>(`/departments/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function listRooms(
  params: {
    departmentId?: string;
    status?: RoomStatusKey;
    includeInactive?: boolean;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<RoomList> {
  const result = await apiRequest<{
    items: RawRoom[];
    total: number;
    page: number;
    pageSize: number;
  }>(
    `/rooms${queryString({
      departmentId: params.departmentId,
      status: params.status,
      includeInactive: params.includeInactive ? "true" : undefined,
      page: params.page,
      pageSize: params.pageSize,
    })}`,
  );

  return {
    items: result.items.map(mapRoom),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
  };
}

export function getRoomStats(departmentId?: string): Promise<RoomStats> {
  return apiRequest<RoomStats>(`/rooms/stats${queryString({ departmentId })}`);
}

export async function createRoom(input: RoomInput): Promise<ApiRoom> {
  const created = await apiRequest<RawRoom>("/rooms", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return mapRoom(created);
}

export async function updateRoom(id: string, input: Partial<RoomInput>): Promise<ApiRoom> {
  const updated = await apiRequest<RawRoom>(`/rooms/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return mapRoom(updated);
}

export async function archiveRoom(id: string): Promise<void> {
  await apiRequest<void>(`/rooms/${encodeURIComponent(id)}`, { method: "DELETE" });
}
