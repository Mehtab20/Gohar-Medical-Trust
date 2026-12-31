import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { PatientGender } from "@prisma/client";
import { CreatePatientDto } from "./dto/patient.dto";

function makeDto(overrides: Record<string, unknown> = {}) {
  return plainToInstance(CreatePatientDto, {
    firstName: "Ayesha",
    lastName: "Khan",
    dateOfBirth: "1992-04-11",
    gender: PatientGender.FEMALE,
    phone: "03001234567",
    bloodGroup: "O+",
    address: { street: "Main Road", city: "Buner", state: "KP", country: "Pakistan" },
    emergencyContact: { name: "Bilal Khan", relationship: "Brother", phone: "03007654321" },
    ...overrides,
  });
}

async function invalidFields(dto: CreatePatientDto): Promise<string[]> {
  const errors = await validate(dto, { whitelist: true });
  return errors.map((error) => error.property);
}

describe("CreatePatientDto", () => {
  it("accepts a complete patient form", async () => {
    await expect(validate(makeDto())).resolves.toHaveLength(0);
  });

  it("rejects a date of birth that is not YYYY-MM-DD", async () => {
    expect(await invalidFields(makeDto({ dateOfBirth: "11/04/1992" }))).toContain("dateOfBirth");
  });

  it("rejects an unknown gender", async () => {
    expect(await invalidFields(makeDto({ gender: "unknown" }))).toContain("gender");
  });

  it("rejects a blood group outside the eight known groups", async () => {
    expect(await invalidFields(makeDto({ bloodGroup: "C+" }))).toContain("bloodGroup");
  });

  it("rejects an empty family name and a short phone", async () => {
    const fields = await invalidFields(makeDto({ lastName: "", phone: "123" }));
    expect(fields).toEqual(expect.arrayContaining(["lastName", "phone"]));
  });

  it("checks a nested emergency contact", async () => {
    const fields = await invalidFields(
      makeDto({ emergencyContact: { name: "", relationship: "", phone: "1" } }),
    );
    expect(fields).toContain("emergencyContact");
  });
});
