import { v } from "convex/values";

export const MEDICATION_CATALOG = [
  { name: "Paracetamol", strength: "500 mg", form: "tablet", route: "oral" },
  { name: "Paracetamol", strength: "1 g", form: "tablet", route: "oral" },
  { name: "Ibuprofen", strength: "400 mg", form: "tablet", route: "oral" },
  { name: "Diclofenac Sodium", strength: "50 mg", form: "tablet", route: "oral" },
  { name: "Amoxicillin", strength: "500 mg", form: "capsule", route: "oral" },
  { name: "Amoxicillin + Clavulanate", strength: "625 mg", form: "tablet", route: "oral" },
  { name: "Azithromycin", strength: "500 mg", form: "tablet", route: "oral" },
  { name: "Ciprofloxacin", strength: "500 mg", form: "tablet", route: "oral" },
  { name: "Metronidazole", strength: "400 mg", form: "tablet", route: "oral" },
  { name: "Ceftriaxone", strength: "1 g", form: "injection", route: "iv" },
  { name: "Omeprazole", strength: "20 mg", form: "capsule", route: "oral" },
  { name: "Ranitidine", strength: "150 mg", form: "tablet", route: "oral" },
  { name: "Metformin", strength: "500 mg", form: "tablet", route: "oral" },
  { name: "Glibenclamide", strength: "5 mg", form: "tablet", route: "oral" },
  { name: "Amlodipine", strength: "5 mg", form: "tablet", route: "oral" },
  { name: "Atenolol", strength: "50 mg", form: "tablet", route: "oral" },
  { name: "Losartan", strength: "50 mg", form: "tablet", route: "oral" },
  { name: "Hydrochlorothiazide", strength: "25 mg", form: "tablet", route: "oral" },
  { name: "Salbutamol", strength: "100 mcg", form: "inhaler", route: "inhalation" },
  { name: "Prednisolone", strength: "10 mg", form: "tablet", route: "oral" },
  { name: "Cetirizine", strength: "10 mg", form: "tablet", route: "oral" },
  { name: "Ondansetron", strength: "4 mg", form: "tablet", route: "oral" },
  { name: "Tramadol", strength: "50 mg", form: "capsule", route: "oral" },
  { name: "Normal Saline", strength: "0.9% 500 ml", form: "infusion", route: "iv" },
  { name: "Dextrose", strength: "5% 500 ml", form: "infusion", route: "iv" },
  { name: "Ferrous Sulphate", strength: "200 mg", form: "tablet", route: "oral" },
  { name: "Folic Acid", strength: "5 mg", form: "tablet", route: "oral" },
  { name: "Vitamin D3", strength: "200,000 IU", form: "injection", route: "im" },
] as const;

export const FREQUENCIES = [
  { value: "once_daily", label: "Once daily (OD)" },
  { value: "twice_daily", label: "Twice daily (BD)" },
  { value: "three_times_daily", label: "Three times daily (TDS)" },
  { value: "four_times_daily", label: "Four times daily (QID)" },
  { value: "every_6_hours", label: "Every 6 hours" },
  { value: "every_8_hours", label: "Every 8 hours" },
  { value: "as_needed", label: "As needed (PRN)" },
  { value: "at_bedtime", label: "At bedtime (HS)" },
] as const;

export const ROUTES = ["oral", "iv", "im", "sc", "topical", "inhalation", "rectal"] as const;

export const prescriptionFields = {
  patientId: v.id("patients"),
  doctorId: v.id("users"),
  medicationName: v.string(),
  dosage: v.string(),
  frequency: v.string(),
  route: v.string(),
  duration: v.string(),
  quantity: v.number(),
  refills: v.number(),
  instructions: v.string(),
  notes: v.optional(v.string()),
};
