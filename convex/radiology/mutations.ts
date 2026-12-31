import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { radiologyOrderFields } from "./validators";
import { recordAudit, requireUser } from "../helpers/access";

const statusValidator = v.union(
  v.literal("ordered"),
  v.literal("scheduled"),
  v.literal("performed"),
  v.literal("report_pending"),
  v.literal("completed"),
  v.literal("cancelled"),
);

export const createRadiologyOrder = mutation({
  args: radiologyOrderFields,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "radiology", "c");
    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found");

    const id = await ctx.db.insert("radiologyOrders", {
      patientId: args.patientId,
      doctorId: args.doctorId,
      imagingType: args.imagingType,
      bodyPart: args.bodyPart,
      priority: args.priority,
      clinicalHistory: args.clinicalHistory,
      status: "ordered",
    });

    await recordAudit(ctx, { action: "create", entityType: "radiologyOrders", entityId: id, userId: user._id });
    return id;
  },
});

export const performImaging = mutation({
  args: {
    orderId: v.id("radiologyOrders"),
    technicianId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "radiology", "u");
    const order = await ctx.db.get(args.orderId);
    if (!order) throw new Error("Order not found");
    if (order.status === "completed" || order.status === "cancelled") {
      throw new Error("This order is closed");
    }

    await ctx.db.patch(args.orderId, {
      status: "report_pending",
      technicianId: args.technicianId,
      performedAt: Date.now(),
    });

    await recordAudit(ctx, { action: "update", entityType: "radiologyOrders", entityId: args.orderId, userId: user._id });
  },
});

export const submitRadiologyReport = mutation({
  args: {
    orderId: v.id("radiologyOrders"),
    report: v.string(),
    radiologistId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "radiology", "u");
    if (!args.report.trim()) throw new Error("Report text is required");

    const order = await ctx.db.get(args.orderId);
    if (!order) throw new Error("Order not found");
    if (order.status === "cancelled") throw new Error("Cannot report on a cancelled order");

    await ctx.db.patch(args.orderId, {
      report: args.report.trim(),
      radiologistId: args.radiologistId,
      status: "completed",
      performedAt: order.performedAt ?? Date.now(),
    });

    await recordAudit(ctx, { action: "update", entityType: "radiologyOrders", entityId: args.orderId, userId: user._id });
  },
});

export const updateRadiologyStatus = mutation({
  args: { orderId: v.id("radiologyOrders"), status: statusValidator },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "radiology", "u");
    const order = await ctx.db.get(args.orderId);
    if (!order) throw new Error("Order not found");

    await ctx.db.patch(args.orderId, { status: args.status });
    await recordAudit(ctx, { action: "update", entityType: "radiologyOrders", entityId: args.orderId, userId: user._id });
  },
});

export const cancelRadiologyOrder = mutation({
  args: { orderId: v.id("radiologyOrders") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "radiology", "d");
    const order = await ctx.db.get(args.orderId);
    if (!order) throw new Error("Order not found");
    if (order.status === "completed") throw new Error("Cannot cancel a completed order");

    await ctx.db.patch(args.orderId, { status: "cancelled" });
    await recordAudit(ctx, { action: "update", entityType: "radiologyOrders", entityId: args.orderId, userId: user._id });
  },
});
