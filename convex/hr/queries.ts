import { v } from "convex/values";
import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

/** Shifts for one calendar day (YYYY-MM-DD) with staff names. */
export const listSchedulesByDate = query({
  args: { date: v.string() },
  handler: async (ctx, args) => {
    await requireUser(ctx, "hr", "r");

    const shifts = await ctx.db
      .query("staffSchedules")
      .withIndex("by_date", (q) => q.eq("date", args.date))
      .collect();

    const profiles = await ctx.db.query("staff").collect();
    const users = await ctx.db.query("users").collect();
    const departments = await ctx.db.query("departments").collect();
    const profileMap = new Map(profiles.map((p) => [p._id, p]));
    const userMap = new Map(users.map((u) => [u._id, u]));
    const deptMap = new Map(departments.map((d) => [d._id, d]));

    return shifts
      .sort((a, b) => a.shiftStart.localeCompare(b.shiftStart))
      .map((s) => {
        const profile = profileMap.get(s.staffId);
        const user = profile ? userMap.get(profile.userId) : undefined;
        return {
          ...s,
          staffName: user?.name ?? "Unknown",
          staffRole: user?.role ?? "unknown",
          employeeId: profile?.employeeId ?? "—",
          departmentName: deptMap.get(s.departmentId)?.name ?? "Unassigned",
        };
      });
  },
});

export const listSchedulesByStaff = query({
  args: { staffId: v.id("staff") },
  handler: async (ctx, args) => {
    await requireUser(ctx, "hr", "r");

    return await ctx.db
      .query("staffSchedules")
      .withIndex("by_staff_date", (q) => q.eq("staffId", args.staffId))
      .collect();
  },
});

export const getAttendanceSummary = query({
  args: { date: v.string() },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return { total: 0, scheduled: 0, checkedIn: 0, checkedOut: 0, absent: 0, onLeave: 0, staffOnDuty: 0 };

    const shifts = await ctx.db
      .query("staffSchedules")
      .withIndex("by_date", (q) => q.eq("date", args.date))
      .collect();

    return {
      total: shifts.length,
      scheduled: shifts.filter((s) => s.status === "scheduled").length,
      checkedIn: shifts.filter((s) => s.status === "checked_in").length,
      checkedOut: shifts.filter((s) => s.status === "checked_out").length,
      absent: shifts.filter((s) => s.status === "absent").length,
      onLeave: shifts.filter((s) => s.status === "on_leave").length,
      staffOnDuty: shifts.filter((s) => s.status === "checked_in" || s.status === "scheduled").length,
    };
  },
});

/** Shift list for one week, used by the rota table. */
export const listSchedulesRange = query({
  args: { startDate: v.string(), days: v.number() },
  handler: async (ctx, args) => {
    await requireUser(ctx, "hr", "r");
    const shifts = await ctx.db.query("staffSchedules").collect();
    const start = new Date(`${args.startDate}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + args.days - 1);
    const endIso = end.toISOString().slice(0, 10);

    return shifts
      .filter((s) => s.date >= args.startDate && s.date <= endIso)
      .sort((a, b) => (a.date + a.shiftStart).localeCompare(b.date + b.shiftStart));
  },
});
