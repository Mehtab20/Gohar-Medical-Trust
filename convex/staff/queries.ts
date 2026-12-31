import { v } from "convex/values";
import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

export const getStaffMember = query({
  args: { staffId: v.id("staff") },
  handler: async (ctx, args) => {
    await requireUser(ctx, "staff", "r");
    const profile = await ctx.db.get(args.staffId);
    if (!profile) return null;

    const user = await ctx.db.get(profile.userId);
    const department = await ctx.db.get(profile.departmentId);
    const shifts = await ctx.db
      .query("staffSchedules")
      .withIndex("by_staff_date", (q) => q.eq("staffId", profile._id))
      .collect();

    return {
      ...profile,
      user: user ? { name: user.name, email: user.email, role: user.role, isActive: user.isActive, phone: user.phone } : null,
      departmentName: department?.name ?? "Unassigned",
      upcomingShifts: shifts
        .filter((s) => s.date >= new Date().toISOString().slice(0, 10))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 10),
    };
  },
});

/** Directory with user and department details joined in. */
export const listStaff = query({
  args: {
    departmentId: v.optional(v.id("departments")),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx, "staff", "r");

    const profiles = args.departmentId
      ? await ctx.db
          .query("staff")
          .withIndex("by_department", (q) => q.eq("departmentId", args.departmentId!))
          .collect()
      : await ctx.db.query("staff").collect();

    const users = await ctx.db.query("users").collect();
    const departments = await ctx.db.query("departments").collect();
    const userMap = new Map(users.map((u) => [u._id, u]));
    const deptMap = new Map(departments.map((d) => [d._id, d]));

    const rows = profiles.map((p) => {
      const user = userMap.get(p.userId);
      return {
        ...p,
        name: user?.name ?? "Unknown",
        email: user?.email ?? "—",
        role: user?.role ?? "unknown",
        isActive: user?.isActive ?? false,
        phone: user?.phone,
        departmentName: deptMap.get(p.departmentId)?.name ?? "Unassigned",
      };
    });

    if (args.search?.trim()) {
      const q = args.search.toLowerCase();
      return rows.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.employeeId.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.departmentName.toLowerCase().includes(q),
      );
    }

    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Users without a staff profile, so the Add Staff form only shows valid options. */
export const listUsersWithoutProfile = query({
  handler: async (ctx) => {
    await requireUser(ctx, "staff", "r");
    const users = await ctx.db.query("users").collect();
    const profiles = await ctx.db.query("staff").collect();
    const taken = new Set(profiles.map((p) => p.userId as string));

    return users
      .filter((u) => !taken.has(u._id as string))
      .map((u) => ({ _id: u._id, name: u.name, email: u.email, role: u.role }));
  },
});

export const getStaffStats = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return { total: 0, fullTime: 0, visiting: 0, doctors: 0, licensesExpiring: 0 };

    const profiles = await ctx.db.query("staff").collect();
    const users = await ctx.db.query("users").collect();
    const userMap = new Map(users.map((u) => [u._id, u]));
    const in60Days = Date.now() + 60 * 24 * 60 * 60 * 1000;

    return {
      total: profiles.length,
      fullTime: profiles.filter((p) => p.employmentType === "full_time").length,
      visiting: profiles.filter((p) => p.employmentType === "visiting").length,
      doctors: profiles.filter((p) => userMap.get(p.userId)?.role === "doctor").length,
      licensesExpiring: profiles.filter(
        (p) => p.licenseExpiryDate && p.licenseExpiryDate <= in60Days,
      ).length,
    };
  },
});
