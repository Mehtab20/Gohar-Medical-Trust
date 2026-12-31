import { v } from "convex/values";

export const IMAGING_CATALOG = [
  { name: "X-Ray Chest PA", code: "XR-CHEST", bodyPart: "chest", modality: "x_ray" },
  { name: "X-Ray Skull", code: "XR-SKULL", bodyPart: "skull", modality: "x_ray" },
  { name: "X-Ray Spine (L/S)", code: "XR-SPINE", bodyPart: "spine", modality: "x_ray" },
  { name: "X-Ray Limb / Joint", code: "XR-LIMB", bodyPart: "limb", modality: "x_ray" },
  { name: "Ultrasound Abdomen", code: "US-ABD", bodyPart: "abdomen", modality: "ultrasound" },
  { name: "Ultrasound Pelvis / Obstetric", code: "US-PELV", bodyPart: "pelvis", modality: "ultrasound" },
  { name: "Ultrasound KUB", code: "US-KUB", bodyPart: "kidney", modality: "ultrasound" },
  { name: "CT Scan Head", code: "CT-HEAD", bodyPart: "head", modality: "ct" },
  { name: "CT Scan Abdomen", code: "CT-ABD", bodyPart: "abdomen", modality: "ct" },
  { name: "MRI Brain", code: "MRI-BRAIN", bodyPart: "brain", modality: "mri" },
  { name: "MRI Lumbar Spine", code: "MRI-LSPINE", bodyPart: "spine", modality: "mri" },
  { name: "ECG / EKG", code: "ECG", bodyPart: "heart", modality: "other" },
] as const;

export const radiologyOrderFields = {
  patientId: v.id("patients"),
  doctorId: v.id("users"),
  imagingType: v.string(),
  bodyPart: v.string(),
  priority: v.union(v.literal("routine"), v.literal("urgent"), v.literal("stat")),
  clinicalHistory: v.optional(v.string()),
};
