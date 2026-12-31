import type { CreateUserInput, UpdateUserInput } from "@/lib/api/users";

export type FieldErrors = Record<string, string>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CreateUserFormValues {
  fullName: string;
  email: string;
  phone: string;
  roleSlug: string;
}

export interface EditUserFormValues {
  fullName: string;
  phone: string;
  staffNumber: string;
  mfaRequired: boolean;
}

export interface ProfileValues {
  fullName: string;
  phone: string;
  staffNumber: string;
}

export function validateCreateUser(values: CreateUserFormValues): FieldErrors {
  const errors: FieldErrors = {};

  const name = values.fullName.trim();
  if (name.length < 2) errors.fullName = "Enter the full name (at least 2 characters).";
  if (name.length > 120) errors.fullName = "Use 120 characters or fewer for the full name.";

  const email = values.email.trim();
  if (email.length === 0) errors.email = "Email is required.";
  else if (email.length > 254) errors.email = "Use 254 characters or fewer for the email.";
  else if (!EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address.";

  if (values.phone.trim().length > 30) errors.phone = "Use 30 characters or fewer for the phone.";

  if (values.roleSlug.trim().length === 0) errors.roleSlug = "Select a role.";

  return errors;
}

export function validateProfile(values: ProfileValues): FieldErrors {
  const errors: FieldErrors = {};
  const name = values.fullName.trim();

  if (name.length < 2) errors.fullName = "Enter the full name (at least 2 characters).";
  if (name.length > 120) errors.fullName = "Use 120 characters or fewer for the full name.";
  if (values.phone.trim().length > 30) errors.phone = "Use 30 characters or fewer for the phone.";
  if (values.staffNumber.trim().length > 30) {
    errors.staffNumber = "Use 30 characters or fewer for the staff number.";
  }

  return errors;
}

export function validateRoleSelection(roleSlugs: readonly string[]): FieldErrors {
  if (roleSlugs.length === 0) {
    return { roleSlugs: "Select at least one role." };
  }
  return {};
}

export function toCreateUserInput(values: CreateUserFormValues, roleSlug: string): CreateUserInput {
  const phone = values.phone.trim();
  return {
    email: values.email.trim().toLowerCase(),
    fullName: values.fullName.trim(),
    phone: phone.length > 0 ? phone : undefined,
    roleSlugs: [roleSlug],
  };
}

export function toUpdateUserInput(values: EditUserFormValues): UpdateUserInput {
  const phone = values.phone.trim();
  const staffNumber = values.staffNumber.trim();
  return {
    fullName: values.fullName.trim(),
    phone: phone.length > 0 ? phone : null,
    staffNumber: staffNumber.length > 0 ? staffNumber : null,
    mfaRequired: values.mfaRequired,
  };
}
