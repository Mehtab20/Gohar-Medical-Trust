import { describe, expect, it } from "vitest";
import {
  toCreateUserInput,
  toUpdateUserInput,
  validateCreateUser,
  validateProfile,
  validateRoleSelection,
} from "./users";

describe("validateCreateUser", () => {
  it("reports missing and invalid values", () => {
    const errors = validateCreateUser({
      fullName: "A",
      email: "not-an-email",
      phone: "1".repeat(31),
      roleSlug: "",
    });

    expect(errors.fullName).toBeDefined();
    expect(errors.email).toBeDefined();
    expect(errors.phone).toBeDefined();
    expect(errors.roleSlug).toBeDefined();
  });

  it("accepts a valid staff account", () => {
    const errors = validateCreateUser({
      fullName: "Ayesha Khan",
      email: "ayesha@example.com",
      phone: "0300 0000000",
      roleSlug: "nurse",
    });

    expect(errors).toEqual({});
  });
});

describe("validateProfile", () => {
  it("checks the name and field lengths", () => {
    expect(validateProfile({ fullName: "", phone: "", staffNumber: "" }).fullName).toBeDefined();
    expect(
      validateProfile({ fullName: "Ayesha Khan", phone: "", staffNumber: "1".repeat(31) })
        .staffNumber,
    ).toBeDefined();
  });
});

describe("validateRoleSelection", () => {
  it("requires at least one role", () => {
    expect(validateRoleSelection([]).roleSlugs).toBeDefined();
    expect(validateRoleSelection(["nurse"])).toEqual({});
  });
});

describe("form mappers", () => {
  it("trims and lowercases the create values", () => {
    expect(
      toCreateUserInput(
        { fullName: "  Ayesha Khan  ", email: " AYESHA@EXAMPLE.COM ", phone: "  ", roleSlug: "nurse" },
        "nurse",
      ),
    ).toEqual({
      fullName: "Ayesha Khan",
      email: "ayesha@example.com",
      phone: undefined,
      roleSlugs: ["nurse"],
    });
  });

  it("sends null for cleared optional edit fields", () => {
    expect(
      toUpdateUserInput({
        fullName: "Ayesha Khan",
        phone: " ",
        staffNumber: " ",
        mfaRequired: true,
      }),
    ).toEqual({
      fullName: "Ayesha Khan",
      phone: null,
      staffNumber: null,
      mfaRequired: true,
    });
  });
});
