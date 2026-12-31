import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { prescriptionFields } from "./validators";
import { recordAudit, requireUser } from "../helpers/access";

export const createPrescription = mutation({
  args: prescriptionFields,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "pharmacy", "c");
    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found");
    if (patient.allergies.length > 0) {
      const allergyHit = patient.allergies.find((a) =>
        args.medicationName.toLowerCase().includes(a.toLowerCase()),
      );
      if (allergyHit) {
        throw new Error(`Allergy warning: patient is allergic to ${allergyHit}`);
      }
    }
    if (args.quantity <= 0) throw new Error("Quantity must be greater than zero");

    const id = await ctx.db.insert("prescriptions", {
      ...args,
      status: "active",
    });

    await recordAudit(ctx, { action: "create", entityType: "prescriptions", entityId: id, userId: user._id });
    return id;
  },
});

export const updatePrescription = mutation({
  args: {
    prescriptionId: v.id("prescriptions"),
    dosage: v.string(),
    frequency: v.string(),
    route: v.string(),
    duration: v.string(),
    quantity: v.number(),
    refills: v.number(),
    instructions: v.string(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "pharmacy", "u");
    const rx = await ctx.db.get(args.prescriptionId);
    if (!rx) throw new Error("Prescription not found");
    if (rx.status !== "active") throw new Error("Only active prescriptions can be edited");

    const { prescriptionId, ...patch } = args;
    await ctx.db.patch(prescriptionId, patch);
    await recordAudit(ctx, { action: "update", entityType: "prescriptions", entityId: prescriptionId, userId: user._id });
  },
});

/**
 * Dispenses a prescription. When a stock item is given, stock is reduced and a
 * matching inventory transaction is written in the same database transaction.
 */
export const dispensePrescription = mutation({
  args: {
    prescriptionId: v.id("prescriptions"),
    inventoryItemId: v.optional(v.id("inventoryItems")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "pharmacy", "u");
    const rx = await ctx.db.get(args.prescriptionId);
    if (!rx) throw new Error("Prescription not found");
    if (rx.status !== "active") throw new Error("Only active prescriptions can be dispensed");

    if (args.inventoryItemId) {
      const item = await ctx.db.get(args.inventoryItemId);
      if (!item) throw new Error("Stock item not found");
      if (item.currentStock < rx.quantity) {
        throw new Error(`Not enough stock: ${item.currentStock} ${item.unitOfMeasure} left`);
      }

      const remaining = item.currentStock - rx.quantity;
      const status =
        remaining <= 0 ? "out_of_stock" : remaining <= item.minimumStock ? "low_stock" : "in_stock";

      await ctx.db.patch(args.inventoryItemId, { currentStock: remaining, status });
      await ctx.db.insert("inventoryTransactions", {
        itemId: args.inventoryItemId,
        type: "sale",
        quantity: rx.quantity,
        unitPrice: item.sellingPrice,
        totalPrice: item.sellingPrice * rx.quantity,
        referenceType: "prescription",
        referenceId: args.prescriptionId,
        performedById: user._id,
        notes: `Dispensed ${rx.medicationName} to patient`,
        transactionDate: Date.now(),
      });
    }

    await ctx.db.patch(args.prescriptionId, {
      status: "dispensed",
      dispensedById: user._id,
      dispensedAt: Date.now(),
    });

    await recordAudit(ctx, { action: "update", entityType: "prescriptions", entityId: args.prescriptionId, userId: user._id });
  },
});

export const completePrescription = mutation({
  args: { prescriptionId: v.id("prescriptions") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "pharmacy", "u");
    const rx = await ctx.db.get(args.prescriptionId);
    if (!rx) throw new Error("Prescription not found");

    await ctx.db.patch(args.prescriptionId, { status: "completed" });
    await recordAudit(ctx, { action: "update", entityType: "prescriptions", entityId: args.prescriptionId, userId: user._id });
  },
});

export const cancelPrescription = mutation({
  args: { prescriptionId: v.id("prescriptions") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "pharmacy", "d");
    const rx = await ctx.db.get(args.prescriptionId);
    if (!rx) throw new Error("Prescription not found");
    if (rx.status === "dispensed") throw new Error("A dispensed prescription cannot be cancelled");

    await ctx.db.patch(args.prescriptionId, { status: "cancelled" });
    await recordAudit(ctx, { action: "update", entityType: "prescriptions", entityId: args.prescriptionId, userId: user._id });
  },
});
