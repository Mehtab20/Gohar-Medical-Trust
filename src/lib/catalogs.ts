/** Static service catalogs used by order and prescription forms. */

export const IMAGING_CATALOG = [
  { name: "X-Ray Chest PA", code: "XR-CHEST", bodyPart: "Chest", modality: "X-Ray" },
  { name: "X-Ray Skull", code: "XR-SKULL", bodyPart: "Skull", modality: "X-Ray" },
  { name: "X-Ray Spine (L/S)", code: "XR-SPINE", bodyPart: "Spine", modality: "X-Ray" },
  { name: "X-Ray Limb / Joint", code: "XR-LIMB", bodyPart: "Limb", modality: "X-Ray" },
  { name: "Ultrasound Abdomen", code: "US-ABD", bodyPart: "Abdomen", modality: "Ultrasound" },
  { name: "Ultrasound Pelvis / Obstetric", code: "US-PELV", bodyPart: "Pelvis", modality: "Ultrasound" },
  { name: "Ultrasound KUB", code: "US-KUB", bodyPart: "Kidney", modality: "Ultrasound" },
  { name: "CT Scan Head", code: "CT-HEAD", bodyPart: "Head", modality: "CT" },
  { name: "CT Scan Abdomen", code: "CT-ABD", bodyPart: "Abdomen", modality: "CT" },
  { name: "MRI Brain", code: "MRI-BRAIN", bodyPart: "Brain", modality: "MRI" },
  { name: "MRI Lumbar Spine", code: "MRI-LSPINE", bodyPart: "Spine", modality: "MRI" },
  { name: "ECG / EKG", code: "ECG", bodyPart: "Heart", modality: "Other" },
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

export const MEDICATION_ROUTES = ["oral", "iv", "im", "sc", "topical", "inhalation", "rectal"] as const;

export const MEDICATION_CATALOG = [
  "Paracetamol 500 mg",
  "Paracetamol 1 g",
  "Ibuprofen 400 mg",
  "Diclofenac Sodium 50 mg",
  "Amoxicillin 500 mg",
  "Amoxicillin + Clavulanate 625 mg",
  "Azithromycin 500 mg",
  "Ciprofloxacin 500 mg",
  "Metronidazole 400 mg",
  "Ceftriaxone 1 g",
  "Omeprazole 20 mg",
  "Ranitidine 150 mg",
  "Metformin 500 mg",
  "Glibenclamide 5 mg",
  "Amlodipine 5 mg",
  "Atenolol 50 mg",
  "Losartan 50 mg",
  "Hydrochlorothiazide 25 mg",
  "Salbutamol Inhaler 100 mcg",
  "Prednisolone 10 mg",
  "Cetirizine 10 mg",
  "Ondansetron 4 mg",
  "Tramadol 50 mg",
  "Normal Saline 0.9% 500 ml",
  "Dextrose 5% 500 ml",
  "Ferrous Sulphate 200 mg",
  "Folic Acid 5 mg",
  "Vitamin D3 200,000 IU",
] as const;

export const BILLING_ITEM_CATEGORIES = [
  "consultation",
  "procedure",
  "surgery",
  "laboratory",
  "radiology",
  "pharmacy",
  "room",
  "other",
] as const;

export const INVENTORY_CATEGORY_LABELS: Record<string, string> = {
  medication: "Medication",
  surgical: "Surgical",
  ppe: "PPE",
  equipment: "Equipment",
  lab_supply: "Lab supply",
  general: "General",
};

export const DEPARTMENTS_FALLBACK = [
  "General Medicine",
  "General Surgery",
  "Emergency",
  "Gynecology",
  "Cardiology",
  "Laboratory",
  "Pharmacy",
  "Radiology",
];
