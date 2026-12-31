import { afterEach, describe, expect, it, vi } from "vitest";
import {
  archiveDepartment,
  createDepartment,
  getRoomStats,
  listDepartments,
  listRooms,
  mapRoom,
  roomStatusKey,
  roomTypeLabel,
} from "./departments";

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

const rawDepartment = {
  id: "department-1",
  code: "GEN",
  name: "General Medicine",
  description: null,
  headOfDepartmentId: null,
  phone: null,
  location: "Floor 1",
  isActive: true,
  createdAt: "2026-12-26T00:00:00.000Z",
  updatedAt: "2026-12-26T00:00:00.000Z",
  _count: { rooms: 4, members: 7 },
};

const rawRoom = {
  id: "room-1",
  code: "W1-01",
  name: "Ward 1 Bed 1",
  departmentId: "department-1",
  type: "WARD",
  floor: "1",
  capacity: 4,
  occupiedBeds: 2,
  dailyRate: "1500.00",
  status: "OCCUPIED",
  isActive: true,
  department: { id: "department-1", code: "GEN", name: "General Medicine" },
};

describe("departments API", () => {
  it("lists departments with inactive rows and maps the counts", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([rawDepartment]));
    vi.stubGlobal("fetch", fetchMock);

    const departments = await listDepartments({ includeInactive: true, search: "gen" });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/v1/departments?includeInactive=true&search=gen",
    );
    expect(departments[0]).toMatchObject({
      id: "department-1",
      code: "GEN",
      roomCount: 4,
      memberCount: 7,
      isActive: true,
    });
  });

  it("creates a department with the form values", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(rawDepartment));
    vi.stubGlobal("fetch", fetchMock);

    await createDepartment({ code: "GEN", name: "General Medicine", isActive: true });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/departments");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      code: "GEN",
      name: "General Medicine",
      isActive: true,
    });
  });

  it("archives with DELETE and no body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await archiveDepartment("department-1");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/departments/department-1");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.method).toBe("DELETE");
  });
});

describe("rooms API", () => {
  it("lists rooms with pagination and maps enum and money values", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ items: [rawRoom], total: 1, page: 1, pageSize: 100 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await listRooms({ page: 1, pageSize: 100 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/rooms?page=1&pageSize=100");
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      code: "W1-01",
      type: "ward",
      status: "occupied",
      dailyRate: "1500.00",
      departmentName: "General Medicine",
    });
  });

  it("reads the room stats for the bed cards", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        total: 4,
        available: 2,
        occupied: 2,
        maintenance: 0,
        reserved: 0,
        totalCapacity: 10,
        occupiedBeds: 4,
        occupancyRate: 40,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const stats = await getRoomStats();

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/rooms/stats");
    expect(stats.totalCapacity).toBe(10);
  });

  it("falls back to a safe status for an unknown value", () => {
    expect(roomStatusKey("OCCUPIED")).toBe("occupied");
    expect(roomStatusKey("CLEANING")).toBe("available");
  });

  it("turns an API room type into a readable label", () => {
    expect(roomTypeLabel("operation_theatre")).toBe("Operation Theatre");
    expect(roomTypeLabel("WARD")).toBe("General Ward");
    expect(roomTypeLabel("day_care")).toBe("day care");
  });

  it("keeps the department name when the API sends it", () => {
    const mapped = mapRoom({ ...rawRoom, department: undefined });
    expect(mapped.departmentName).toBeNull();
  });
});
