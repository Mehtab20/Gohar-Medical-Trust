import { v } from "convex/values";
import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

const statusValidator = v.union(
  v.literal("active"),
  v.literal("dispensed"),
  v.literal("completed"),
  v.literal("cancelled"),
);

export const getPrescription = query({
  args: { prescriptionId: v.id("prescriptions") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return await ctx.db.get(args.prescriptionId);
  },
});

export const listPrescriptions = query({
  args: { status: v.optional(statusValidator), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireUser(ctx, "pharmacy", "r");
    const limit = args.limit ?? 100;

    if (args.status) {
      return await ctx.db
        .query("prescriptions")
        .withIndex("by_status", (q) => q.eq("status", args.status!))
        .order("desc")
        .take(limit);
    }

    return await ctx.db.query("prescriptions").order("desc").take(limit);
  },
});

export const listPrescriptionsByPatient = query({
  args: { patientId: v.id("patients") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    return await ctx.db
      .query("prescriptions")
      .withIndex("by_patient", (q) => q.eq("patientId", args.patientId))
      .order("desc")
      .collect();
  },
});

/** Active prescriptions with patient names and matching stock, oldest first. */
export const listDispenseQueue = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    const active = await ctx.db
      .query("prescriptions")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .collect();

    const patients = await ctx.db.query("patients").collect();
    const patientMap = new Map(patients.map((p) => [p._id, p]));

    const items = await ctx.db.query("inventoryItems").collect();

    return active
      .sort((a, b) => a._creationTime - b._creationTime)
      .map((rx) => {
        const patient = patientMap.get(rx.patientId);
        const stock = items.find(
          (i) => i.category === "medication" && i.name.toLowerCase() === rx.medicationName.toLowerCase(),
        );
        return {
          ...rx,
          patientName: patient ? `${patient.firstName} ${patient.lastName}` : "Unknown patient",
          patientMrn: patient?.medicalRecordNumber ?? "—",
          stockAvailable: stock?.currentStock ?? 0,
          stockItemId: stock?._id ?? null,
          stockUnitPrice: stock?.sellingPrice ?? 0,
          hasEnoughStock: (stock?.currentStock ?? 0) >= rx.quantity,
        };
      });
  },
});

export const getPharmacyStats = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return { active: 0, dispensed: 0, completed: 0, cancelled: 0, total: 0, lowStock: 0 };

    const rx = await ctx.db.query("prescriptions").collect();
    const items = await ctx.db.query("inventoryItems").collect();

    return {
      active: rx.filter((r) => r.status === "active").length,
      dispensed: rx.filter((r) => r.status === "dispensed").length,
      completed: rx.filter((r) => r.status === "completed").length,
      cancelled: rx.filter((r) => r.status === "cancelled").length,
      total: rx.length,
      lowStock: items.filter(
        (i) => i.category === "medication" && i.currentStock <= i.minimumStock,
      ).length,
    };
  },
});
