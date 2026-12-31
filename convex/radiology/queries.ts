import { v } from "convex/values";
import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

const statusValidator = v.union(
  v.literal("ordered"),
  v.literal("scheduled"),
  v.literal("performed"),
  v.literal("report_pending"),
  v.literal("completed"),
  v.literal("cancelled"),
);

export const getRadiologyOrder = query({
  args: { orderId: v.id("radiologyOrders") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return await ctx.db.get(args.orderId);
  },
});

export const listRadiologyOrders = query({
  args: {
    status: v.optional(statusValidator),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx, "radiology", "r");
    const limit = args.limit ?? 50;

    if (args.status) {
      return await ctx.db
        .query("radiologyOrders")
        .withIndex("by_status", (q) => q.eq("status", args.status!))
        .order("desc")
        .take(limit);
    }

    return await ctx.db.query("radiologyOrders").order("desc").take(limit);
  },
});

export const listRadiologyOrdersByPatient = query({
  args: { patientId: v.id("patients") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    return await ctx.db
      .query("radiologyOrders")
      .withIndex("by_patient", (q) => q.eq("patientId", args.patientId))
      .order("desc")
      .collect();
  },
});

export const getRadiologyWorklist = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) {
      return { ordered: 0, scheduled: 0, performed: 0, reportPending: 0, completed: 0, cancelled: 0, total: 0 };
    }

    const orders = await ctx.db.query("radiologyOrders").collect();
    return {
      ordered: orders.filter((o) => o.status === "ordered").length,
      scheduled: orders.filter((o) => o.status === "scheduled").length,
      performed: orders.filter((o) => o.status === "performed").length,
      reportPending: orders.filter((o) => o.status === "report_pending").length,
      completed: orders.filter((o) => o.status === "completed").length,
      cancelled: orders.filter((o) => o.status === "cancelled").length,
      total: orders.length,
    };
  },
});
