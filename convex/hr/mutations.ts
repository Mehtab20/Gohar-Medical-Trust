import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { recordAudit, requireUser } from "../helpers/access";

const scheduleStatus = v.union(
  v.literal("scheduled"),
  v.literal("checked_in"),
  v.literal("checked_out"),
  v.literal("absent"),
  v.literal("on_leave"),
);

export const createSchedule = mutation({
  args: {
    staffId: v.id("staff"),
    date: v.string(),
    shiftStart: v.string(),
    shiftEnd: v.string(),
    departmentId: v.id("departments"),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "hr", "c");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.date)) throw new Error("Date must use YYYY-MM-DD");
    if (!/^\d{2}:\d{2}$/.test(args.shiftStart) || !/^\d{2}:\d{2}$/.test(args.shiftEnd)) {
      throw new Error("Shift times must use HH:MM");
    }
    if (args.shiftEnd <= args.shiftStart) throw new Error("Shift end must be after shift start");

    const duplicate = await ctx.db
      .query("staffSchedules")
      .withIndex("by_staff_date", (q) => q.eq("staffId", args.staffId).eq("date", args.date))
      .first();
    if (duplicate) throw new Error("This staff member already has a shift on that date");

    const id = await ctx.db.insert("staffSchedules", { ...args, status: "scheduled" });
    await recordAudit(ctx, { action: "create", entityType: "staffSchedules", entityId: id, userId: user._id });
    return id;
  },
});

export const updateScheduleStatus = mutation({
  args: { scheduleId: v.id("staffSchedules"), status: scheduleStatus },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "hr", "u");
    const shift = await ctx.db.get(args.scheduleId);
    if (!shift) throw new Error("Shift not found");

    await ctx.db.patch(args.scheduleId, { status: args.status });
    await recordAudit(ctx, { action: "update", entityType: "staffSchedules", entityId: args.scheduleId, userId: user._id });
  },
});

export const updateSchedule = mutation({
  args: {
    scheduleId: v.id("staffSchedules"),
    shiftStart: v.string(),
    shiftEnd: v.string(),
    departmentId: v.id("departments"),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "hr", "u");
    if (args.shiftEnd <= args.shiftStart) throw new Error("Shift end must be after shift start");

    const { scheduleId, ...patch } = args;
    await ctx.db.patch(scheduleId, patch);
    await recordAudit(ctx, { action: "update", entityType: "staffSchedules", entityId: scheduleId, userId: user._id });
  },
});

export const deleteSchedule = mutation({
  args: { scheduleId: v.id("staffSchedules") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "hr", "d");
    await ctx.db.delete(args.scheduleId);
    await recordAudit(ctx, { action: "delete", entityType: "staffSchedules", entityId: args.scheduleId, userId: user._id });
  },
});
