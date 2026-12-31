import type { PatientFormData } from "@/components/forms/patient-form";
import type { CreatePatientInput } from "@/lib/api/patients";

export type PatientFieldErrors = Partial<Record<
  "firstName" | "lastName" | "dateOfBirth" | "gender" | "phone" | "email" | "emergency",
  string
>>;

const GENDERS = ["male", "female", "other"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isFilled(value: string | undefined): boolean {
  return (value ?? "").trim().length > 0;
}

/**
 * Checks the registration and edit form. It returns one message per field, so
 * the form can point at the field that needs the change.
 */
export function validatePatient(values: PatientFormData): PatientFieldErrors {
  const errors: PatientFieldErrors = {};

  if (!isFilled(values.firstName)) errors.firstName = "Enter the first name.";
  else if (values.firstName.trim().length > 80) errors.firstName = "Use 80 characters or fewer.";

  if (!isFilled(values.lastName)) errors.lastName = "Enter the family name.";
  else if (values.lastName.trim().length > 80) errors.lastName = "Use 80 characters or fewer.";

  if (!isFilled(values.dateOfBirth)) {
    errors.dateOfBirth = "Enter the date of birth.";
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth)) {
    errors.dateOfBirth = "Use the year-month-day form.";
  } else {
    const date = new Date(`${values.dateOfBirth}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) errors.dateOfBirth = "Enter a real date.";
    else if (date.getTime() > Date.now()) errors.dateOfBirth = "The date of birth cannot be in the future.";
  }

  if (!GENDERS.includes(values.gender)) errors.gender = "Choose a gender.";

  if (!isFilled(values.phone)) errors.phone = "Enter a phone number.";
  else if (values.phone.trim().length < 5) errors.phone = "Enter at least 5 characters.";
  else if (values.phone.trim().length > 30) errors.phone = "Use 30 characters or fewer.";

  if (isFilled(values.email) && !EMAIL.test(values.email!.trim())) {
    errors.email = "Enter a valid email address.";
  }

  const contact = values.emergencyContact;
  const contactFields = [contact.name, contact.relationship, contact.phone];
  const filled = contactFields.filter((field) => isFilled(field)).length;
  if (filled > 0 && filled < 3) {
    errors.emergency = "Complete the name, the relationship and the phone, or leave all three empty.";
  }

  return errors;
}

function optional(value: string | undefined): string | undefined {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Form values → the REST payload. Empty optional values are left out. */
export function toPatientInput(values: PatientFormData): CreatePatientInput {
  const address = values.address;
  const hasAddress = [address.street, address.city, address.state, address.zipCode, address.country].some(
    (field) => isFilled(field),
  );
  const contact = values.emergencyContact;
  const hasContact = [contact.name, contact.relationship, contact.phone].every((field) => isFilled(field));

  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    dateOfBirth: values.dateOfBirth,
    gender: values.gender.toUpperCase() as CreatePatientInput["gender"],
    ...(optional(values.bloodGroup) ? { bloodGroup: values.bloodGroup } : {}),
    phone: values.phone.trim(),
    ...(optional(values.email) ? { email: values.email!.trim() } : {}),
    ...(hasAddress
      ? {
          address: {
            ...(optional(address.street) ? { street: address.street.trim() } : {}),
            ...(optional(address.city) ? { city: address.city.trim() } : {}),
            ...(optional(address.state) ? { state: address.state.trim() } : {}),
            ...(optional(address.zipCode) ? { zipCode: address.zipCode.trim() } : {}),
            ...(optional(address.country) ? { country: address.country.trim() } : {}),
          },
        }
      : {}),
    ...(hasContact
      ? {
          emergencyContact: {
            name: contact.name.trim(),
            relationship: contact.relationship.trim(),
            phone: contact.phone.trim(),
          },
        }
      : {}),
    ...(optional(values.insuranceProvider) ? { insuranceProvider: values.insuranceProvider!.trim() } : {}),
    ...(optional(values.insurancePolicyNumber)
      ? { insurancePolicyNumber: values.insurancePolicyNumber!.trim() }
      : {}),
    allergies: values.allergies,
    chronicConditions: values.chronicConditions,
  };
}
