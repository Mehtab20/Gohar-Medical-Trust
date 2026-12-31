import { afterEach, describe, expect, it, vi } from "vitest";
import { archivePatient, getPatient, listPatients, mapPatient, setPatientStatus } from "./patients";
import type { ApiPatient } from "./patients";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const raw: ApiPatient = {
  id: "11111111-1111-1111-1111-111111111111",
  medicalRecordNumber: "GMT-2026-12345",
  firstName: "Ayesha",
  lastName: "Khan",
  dateOfBirth: "1992-04-11T00:00:00.000Z",
  gender: "FEMALE",
  bloodGroup: null,
  phone: "03001234567",
  email: null,
  addressStreet: "Main Road",
  addressCity: "Buner",
  addressState: "KP",
  addressZipCode: null,
  addressCountry: "Pakistan",
  emergencyName: null,
  emergencyRelationship: null,
  emergencyPhone: null,
  insuranceProvider: null,
  insurancePolicyNumber: null,
  allergies: ["Penicillin"],
  chronicConditions: [],
  notes: null,
  registrationDate: "2026-12-26T10:00:00.000Z",
  status: "ACTIVE",
  legacyConvexId: "abc123",
  createdAt: "2026-12-26T10:00:00.000Z",
  updatedAt: "2026-12-26T10:00:00.000Z",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("mapPatient", () => {
  it("makes the view shape the screens use", () => {
    const view = mapPatient(raw);
    expect(view).toMatchObject({
      _id: raw.id,
      fullName: "Ayesha Khan",
      dateOfBirth: "1992-04-11",
      gender: "female",
      status: "active",
      bloodGroup: "",
      email: "",
      legacyConvexId: "abc123",
    });
    expect(view.address).toEqual({
      street: "Main Road",
      city: "Buner",
      state: "KP",
      zipCode: "",
      country: "Pakistan",
    });
  });

  it("maps the other gender and status values", () => {
    const view = mapPatient({ ...raw, gender: "OTHER", status: "DECEASED" });
    expect(view.gender).toBe("other");
    expect(view.status).toBe("deceased");
  });
});

describe("patient calls", () => {
  it("lists with search, status and page", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [], total: 0, page: 2, pageSize: 25 }));
    vi.stubGlobal("fetch", fetchMock);

    await listPatients({ search: "khan", status: "ACTIVE", page: 2, pageSize: 25 });

    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("/patients?");
    expect(url).toContain("search=khan");
    expect(url).toContain("status=ACTIVE");
    expect(url).toContain("page=2");
  });

  it("encodes the id in the path", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(raw));
    vi.stubGlobal("fetch", fetchMock);

    await getPatient(raw.id);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`/api/v1/patients/${raw.id}`);
  });

  it("sends a status change as PATCH", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ...raw, status: "INACTIVE" }));
    vi.stubGlobal("fetch", fetchMock);

    await setPatientStatus(raw.id, "INACTIVE");
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/status");
    expect((init as RequestInit).method).toBe("PATCH");
    expect((init as RequestInit).body).toBe(JSON.stringify({ status: "INACTIVE" }));
  });

  it("archives with DELETE and no body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(archivePatient(raw.id)).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe(`/api/v1/patients/${raw.id}`);
    expect((init as RequestInit).method).toBe("DELETE");
  });
});
