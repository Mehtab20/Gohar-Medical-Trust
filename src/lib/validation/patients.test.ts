import { describe, expect, it } from "vitest";
import { toPatientInput, validatePatient } from "./patients";
import type { PatientFormData } from "@/components/forms/patient-form";

function form(overrides: Partial<PatientFormData> = {}): PatientFormData {
  return {
    firstName: "Ayesha",
    lastName: "Khan",
    dateOfBirth: "1992-04-11",
    gender: "female",
    bloodGroup: "O+",
    phone: "03001234567",
    email: "",
    address: { street: "", city: "", state: "", zipCode: "", country: "Pakistan" },
    emergencyContact: { name: "", relationship: "", phone: "" },
    insuranceProvider: "",
    insurancePolicyNumber: "",
    allergies: [],
    chronicConditions: [],
    ...overrides,
  };
}

describe("validatePatient", () => {
  it("accepts a complete name, date and phone", () => {
    expect(validatePatient(form())).toEqual({});
  });

  it("asks for the name, the date of birth and the phone", () => {
    const errors = validatePatient(
      form({
        firstName: " ",
        lastName: "",
        dateOfBirth: "",
        phone: "",
      }),
    );
    expect(errors).toMatchObject({
      firstName: expect.any(String),
      lastName: expect.any(String),
      dateOfBirth: expect.any(String),
      phone: expect.any(String),
    });
  });

  it("rejects a birth date in the future", () => {
    expect(validatePatient(form({ dateOfBirth: "2999-01-01" })).dateOfBirth).toContain("future");
  });

  it("rejects a bad email address", () => {
    expect(validatePatient(form({ email: "not-an-email" })).email).toContain("valid email");
  });

  it("rejects a half-filled emergency contact", () => {
    const errors = validatePatient(
      form({ emergencyContact: { name: "Bilal", relationship: "", phone: "" } }),
    );
    expect(errors.emergency).toContain("all three");
  });

  it("rejects a phone number that is too short", () => {
    expect(validatePatient(form({ phone: "123" })).phone).toContain("5 characters");
  });
});

describe("toPatientInput", () => {
  it("sends the gender in the API form and drops empty optional fields", () => {
    const input = toPatientInput(form());
    expect(input.gender).toBe("FEMALE");
    expect(input.email).toBeUndefined();
    // The form starts with the country filled in.
    expect(input.address).toEqual({ country: "Pakistan" });
    expect(input.emergencyContact).toBeUndefined();
    expect(input.insuranceProvider).toBeUndefined();
  });

  it("sends a filled address and a complete emergency contact", () => {
    const input = toPatientInput(
      form({
        address: { street: "Main Road", city: "Buner", state: "KP", zipCode: "19290", country: "Pakistan" },
        emergencyContact: { name: "Bilal", relationship: "Brother", phone: "03007654321" },
      }),
    );
    expect(input.address).toEqual({
      street: "Main Road",
      city: "Buner",
      state: "KP",
      zipCode: "19290",
      country: "Pakistan",
    });
    expect(input.emergencyContact).toEqual({
      name: "Bilal",
      relationship: "Brother",
      phone: "03007654321",
    });
  });

  it("leaves the address out when every field is empty", () => {
    const input = toPatientInput(
      form({ address: { street: "", city: "", state: "", zipCode: "", country: "" } }),
    );
    expect(input.address).toBeUndefined();
  });

  it("trims the names and the phone", () => {
    const input = toPatientInput(form({ firstName: "  Ayesha ", lastName: " Khan ", phone: " 0300 " }));
    expect(input.firstName).toBe("Ayesha");
    expect(input.lastName).toBe("Khan");
    expect(input.phone).toBe("0300");
  });
});
