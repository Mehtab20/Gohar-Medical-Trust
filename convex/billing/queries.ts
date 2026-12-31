import { v } from "convex/values";
import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

const invoiceStatus = v.union(
  v.literal("draft"),
  v.literal("issued"),
  v.literal("partial_paid"),
  v.literal("paid"),
  v.literal("overdue"),
  v.literal("cancelled"),
  v.literal("refunded"),
);

const claimStatus = v.union(
  v.literal("draft"),
  v.literal("submitted"),
  v.literal("under_review"),
  v.literal("approved"),
  v.literal("denied"),
  v.literal("partially_approved"),
);

export { claimStatus, invoiceStatus };

export const getInvoice = query({
  args: { invoiceId: v.id("billingInvoices") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return await ctx.db.get(args.invoiceId);
  },
});

export const listInvoices = query({
  args: { status: v.optional(invoiceStatus), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireUser(ctx, "billing", "r");
    const limit = args.limit ?? 100;

    if (args.status) {
      return await ctx.db
        .query("billingInvoices")
        .withIndex("by_status", (q) => q.eq("status", args.status!))
        .order("desc")
        .take(limit);
    }

    return await ctx.db.query("billingInvoices").order("desc").take(limit);
  },
});

export const listInvoicesByPatient = query({
  args: { patientId: v.id("patients") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    return await ctx.db
      .query("billingInvoices")
      .withIndex("by_patient", (q) => q.eq("patientId", args.patientId))
      .order("desc")
      .collect();
  },
});

export const listPayments = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireUser(ctx, "billing", "r");
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_date")
      .order("desc")
      .take(args.limit ?? 100);

    const invoices = await ctx.db.query("billingInvoices").collect();
    const patients = await ctx.db.query("patients").collect();
    const invoiceMap = new Map(invoices.map((i) => [i._id, i]));
    const patientMap = new Map(patients.map((p) => [p._id, p]));

    return payments.map((p) => ({
      ...p,
      invoiceNumber: invoiceMap.get(p.invoiceId)?.invoiceNumber ?? "—",
      patientName: patientMap.get(p.patientId)
        ? `${patientMap.get(p.patientId)!.firstName} ${patientMap.get(p.patientId)!.lastName}`
        : "Unknown patient",
    }));
  },
});

export const listPaymentsByInvoice = query({
  args: { invoiceId: v.id("billingInvoices") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    return await ctx.db
      .query("payments")
      .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
      .order("desc")
      .collect();
  },
});

export const getBillingStats = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) {
      return {
        totalInvoiced: 0, collected: 0, outstanding: 0, todayCollected: 0,
        invoices: 0, drafts: 0, paid: 0, overdue: 0, claimsPending: 0,
      };
    }

    const invoices = await ctx.db.query("billingInvoices").collect();
    const payments = await ctx.db.query("payments").collect();
    const claims = await ctx.db.query("insuranceClaims").collect();

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const live = invoices.filter(
      (i) => i.status !== "cancelled" && i.status !== "refunded" && i.status !== "draft",
    );

    return {
      totalInvoiced: live.reduce((sum, i) => sum + i.totalAmount, 0),
      collected: live.reduce((sum, i) => sum + i.amountPaid, 0),
      outstanding: live.reduce((sum, i) => sum + i.balanceDue, 0),
      todayCollected: payments
        .filter((p) => p.paymentDate >= startOfDay.getTime())
        .reduce((sum, p) => sum + p.amount, 0),
      invoices: invoices.length,
      drafts: invoices.filter((i) => i.status === "draft").length,
      paid: invoices.filter((i) => i.status === "paid").length,
      overdue: invoices.filter((i) => i.status === "overdue").length,
      claimsPending: claims.filter((c) => c.status === "submitted" || c.status === "under_review").length,
    };
  },
});

export const listInsuranceClaims = query({
  args: { status: v.optional(claimStatus) },
  handler: async (ctx, args) => {
    await requireUser(ctx, "billing", "r");

    const claims = args.status
      ? await ctx.db
          .query("insuranceClaims")
          .withIndex("by_status", (q) => q.eq("status", args.status!))
          .collect()
      : await ctx.db.query("insuranceClaims").collect();

    const invoices = await ctx.db.query("billingInvoices").collect();
    const patients = await ctx.db.query("patients").collect();
    const invoiceMap = new Map(invoices.map((i) => [i._id, i]));
    const patientMap = new Map(patients.map((p) => [p._id, p]));

    return claims
      .sort((a, b) => b._creationTime - a._creationTime)
      .map((c) => ({
        ...c,
        invoiceNumber: invoiceMap.get(c.invoiceId)?.invoiceNumber ?? "—",
        patientName: patientMap.get(c.patientId)
          ? `${patientMap.get(c.patientId)!.firstName} ${patientMap.get(c.patientId)!.lastName}`
          : "Unknown patient",
      }));
  },
});

export const getInsuranceClaim = query({
  args: { claimId: v.id("insuranceClaims") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return await ctx.db.get(args.claimId);
  },
});
