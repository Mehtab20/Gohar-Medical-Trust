import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { recordAudit, requireUser } from "../helpers/access";

const employmentType = v.union(
  v.literal("full_time"),
  v.literal("part_time"),
  v.literal("contract"),
  v.literal("visiting"),
);

const shiftPreference = v.union(
  v.literal("morning"),
  v.literal("evening"),
  v.literal("night"),
  v.literal("rotating"),
);

export const createStaffProfile = mutation({
  args: {
    userId: v.id("users"),
    departmentId: v.id("departments"),
    employeeId: v.string(),
    specialization: v.optional(v.string()),
    qualification: v.array(v.string()),
    licenseNumber: v.optional(v.string()),
    licenseExpiryDate: v.optional(v.number()),
    dateOfJoining: v.number(),
    employmentType,
    shiftPreference,
    consultationFee: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "staff", "c");
    if (!args.employeeId.trim()) throw new Error("Employee ID is required");

    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) throw new Error("User not found");

    const existingProfile = await ctx.db
      .query("staff")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    if (existingProfile) throw new Error("This user already has a staff profile");

    const duplicate = await ctx.db
      .query("staff")
      .withIndex("by_employee_id", (q) => q.eq("employeeId", args.employeeId.trim()))
      .first();
    if (duplicate) throw new Error(`Employee ID ${args.employeeId} already exists`);

    const id = await ctx.db.insert("staff", {
      ...args,
      employeeId: args.employeeId.trim(),
    });

    await recordAudit(ctx, { action: "create", entityType: "staff", entityId: id, userId: user._id });
    return id;
  },
});

export const updateStaffProfile = mutation({
  args: {
    staffId: v.id("staff"),
    departmentId: v.id("departments"),
    specialization: v.optional(v.string()),
    qualification: v.array(v.string()),
    licenseNumber: v.optional(v.string()),
    licenseExpiryDate: v.optional(v.number()),
    employmentType,
    shiftPreference,
    consultationFee: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "staff", "u");
    const profile = await ctx.db.get(args.staffId);
    if (!profile) throw new Error("Staff profile not found");

    const { staffId, ...patch } = args;
    await ctx.db.patch(staffId, patch);
    await recordAudit(ctx, { action: "update", entityType: "staff", entityId: staffId, userId: user._id });
  },
});

export const deleteStaffProfile = mutation({
  args: { staffId: v.id("staff") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "staff", "d");

    const shifts = await ctx.db
      .query("staffSchedules")
      .withIndex("by_date")
      .collect()
      .then((rows) => rows.filter((r) => r.staffId === args.staffId).length);
    if (shifts > 0) throw new Error("Remove the staff member's shifts before deleting the profile");

    await ctx.db.delete(args.staffId);
    await recordAudit(ctx, { action: "delete", entityType: "staff", entityId: args.staffId, userId: user._id });
  },
});
