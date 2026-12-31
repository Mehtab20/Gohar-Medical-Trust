import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { getCurrentUser, recordAudit, requireUser } from "../helpers/access";

const settingsFields = {
  hospitalName: v.string(),
  tagline: v.string(),
  phone: v.string(),
  email: v.string(),
  address: v.string(),
  currency: v.string(),
  taxPercent: v.number(),
  appointmentSlotMinutes: v.number(),
  lowStockThreshold: v.number(),
  invoicePrefix: v.string(),
};

export const updateSettings = mutation({
  args: settingsFields,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "admin", "u");
    if (!args.hospitalName.trim()) throw new Error("Hospital name is required");
    if (args.taxPercent < 0 || args.taxPercent > 100) throw new Error("Tax must be between 0 and 100");
    if (args.appointmentSlotMinutes < 5) throw new Error("Slot length must be at least 5 minutes");

    const existing = await ctx.db.query("settings").first();
    if (existing) {
      await ctx.db.patch(existing._id, { ...args, updatedAt: Date.now() });
      await recordAudit(ctx, { action: "update", entityType: "settings", entityId: existing._id, userId: user._id });
      return existing._id;
    }

    const id = await ctx.db.insert("settings", { ...args, updatedAt: Date.now() });
    await recordAudit(ctx, { action: "create", entityType: "settings", entityId: id, userId: user._id });
    return id;
  },
});

/** Creates the default settings row on first run. Idempotent. */
export const ensureSettings = mutation({
  args: {},
  handler: async (ctx) => {
    const current = await getCurrentUser(ctx);
    if (!current) throw new Error("Unauthenticated");

    const existing = await ctx.db.query("settings").first();
    if (existing) return existing._id;

    return await ctx.db.insert("settings", {
      hospitalName: "Gohar Hospital & Trust",
      tagline: "Compassionate care for Buner, 24/7",
      phone: "+92 900 000000",
      email: "info@goharhospital.com",
      address: "Totalai, Tehsil Khudukhel, District Buner, Khyber Pakhtunkhwa",
      currency: "PKR",
      taxPercent: 0,
      appointmentSlotMinutes: 30,
      lowStockThreshold: 10,
      invoicePrefix: "INV",
      updatedAt: Date.now(),
    });
  },
});
