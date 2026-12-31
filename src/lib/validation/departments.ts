import type { DepartmentInput, RoomInput } from "@/lib/api/departments";

export type FieldErrors = Record<string, string>;

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/;

export interface DepartmentFormValues {
  code: string;
  name: string;
  description: string;
  location: string;
  phone: string;
  isActive: boolean;
}

export interface RoomFormValues {
  code: string;
  name: string;
  departmentId: string;
  type: string;
  floor: string;
  capacity: string;
  dailyRate: string;
}

/** The API stores codes in upper case, so the form does the same. */
export function normalizeCode(value: string): string {
  return value.trim().toUpperCase();
}

export function validateDepartment(values: DepartmentFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const code = normalizeCode(values.code);
  const name = values.name.trim();

  if (code.length < 2) errors.code = "Enter a code of at least 2 characters.";
  else if (code.length > 20) errors.code = "Use 20 characters or fewer for the code.";
  else if (!CODE_PATTERN.test(code)) {
    errors.code = "Use upper case letters, digits, hyphen or underscore only.";
  }

  if (name.length < 2) errors.name = "Enter the department name.";
  else if (name.length > 120) errors.name = "Use 120 characters or fewer for the name.";

  if (values.description.trim().length > 500) {
    errors.description = "Use 500 characters or fewer for the description.";
  }
  if (values.location.trim().length > 120) {
    errors.location = "Use 120 characters or fewer for the location.";
  }
  if (values.phone.trim().length > 30) errors.phone = "Use 30 characters or fewer for the phone.";

  return errors;
}

export function toDepartmentInput(values: DepartmentFormValues): Required<DepartmentInput> {
  return {
    code: normalizeCode(values.code),
    name: values.name.trim(),
    description: values.description.trim(),
    location: values.location.trim(),
    phone: values.phone.trim(),
    isActive: values.isActive,
  };
}

export function validateRoom(values: RoomFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const code = normalizeCode(values.code);
  const name = values.name.trim() || code;

  if (code.length === 0) errors.code = "Enter the room number.";
  else if (code.length > 20) errors.code = "Use 20 characters or fewer for the room number.";
  else if (!CODE_PATTERN.test(code)) {
    errors.code = "Use upper case letters, digits, hyphen or underscore only.";
  }

  if (name.length > 80) errors.name = "Use 80 characters or fewer for the room name.";
  if (values.departmentId.trim().length === 0) {
    errors.departmentId = "Select a department.";
  }
  if (values.floor.trim().length > 40) errors.floor = "Use 40 characters or fewer for the floor.";

  const capacity = Number(values.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) {
    errors.capacity = "Enter a whole number of beds between 1 and 50.";
  }

  const rate = Number(values.dailyRate);
  if (!Number.isFinite(rate) || rate < 0) {
    errors.dailyRate = "Enter a rate of 0 or more.";
  } else if (Math.round(rate * 100) !== rate * 100) {
    errors.dailyRate = "Use at most 2 decimal places.";
  }

  return errors;
}

export function toRoomInput(values: RoomFormValues): RoomInput {
  const floor = values.floor.trim();
  const name = values.name.trim();
  return {
    code: normalizeCode(values.code),
    name: name.length > 0 ? name : normalizeCode(values.code),
    departmentId: values.departmentId,
    type: values.type,
    floor: floor.length > 0 ? floor : undefined,
    capacity: Number(values.capacity),
    dailyRate: Number(values.dailyRate),
  };
}
