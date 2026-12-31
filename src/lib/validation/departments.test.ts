import { describe, expect, it } from "vitest";
import {
  normalizeCode,
  toDepartmentInput,
  toRoomInput,
  validateDepartment,
  validateRoom,
  type DepartmentFormValues,
  type RoomFormValues,
} from "./departments";

const departmentValues: DepartmentFormValues = {
  code: " gen ",
  name: "General Medicine",
  description: "Ward and clinic",
  location: "Floor 1",
  phone: "1234",
  isActive: true,
};

const roomValues: RoomFormValues = {
  code: " w1-01 ",
  name: "",
  departmentId: "department-1",
  type: "ward",
  floor: "1",
  capacity: "4",
  dailyRate: "1500.50",
};

describe("department form checks", () => {
  it("accepts a valid department", () => {
    expect(validateDepartment(departmentValues)).toEqual({});
  });

  it("requires an upper case code and a name", () => {
    const errors = validateDepartment({ ...departmentValues, code: "G", name: " " });
    expect(errors.code).toBeDefined();
    expect(errors.name).toBeDefined();
  });

  it("rejects a code with characters the API does not allow", () => {
    expect(validateDepartment({ ...departmentValues, code: "GEN 1" }).code).toBeDefined();
    expect(validateDepartment({ ...departmentValues, code: "GEN!" }).code).toBeDefined();
  });

  it("normalises the code and trims the text fields", () => {
    expect(normalizeCode(" gen ")).toBe("GEN");
    expect(toDepartmentInput(departmentValues)).toEqual({
      code: "GEN",
      name: "General Medicine",
      description: "Ward and clinic",
      location: "Floor 1",
      phone: "1234",
      isActive: true,
    });
  });
});

describe("room form checks", () => {
  it("accepts a valid room", () => {
    expect(validateRoom(roomValues)).toEqual({});
  });

  it("requires a department and a whole number of beds", () => {
    const errors = validateRoom({ ...roomValues, departmentId: "", capacity: "0" });
    expect(errors.departmentId).toBeDefined();
    expect(errors.capacity).toBeDefined();
  });

  it("rejects more than 2 decimal places in the rate", () => {
    expect(validateRoom({ ...roomValues, dailyRate: "10.555" }).dailyRate).toBeDefined();
    expect(validateRoom({ ...roomValues, dailyRate: "-1" }).dailyRate).toBeDefined();
  });

  it("uses the room number as the name when the name is empty", () => {
    expect(toRoomInput(roomValues)).toEqual({
      code: "W1-01",
      name: "W1-01",
      departmentId: "department-1",
      type: "ward",
      floor: "1",
      capacity: 4,
      dailyRate: 1500.5,
    });
  });
});
