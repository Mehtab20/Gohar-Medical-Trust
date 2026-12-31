import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

export const getSettings = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return await ctx.db.query("settings").first();
  },
});

/** Counts used by the admin overview hub. */
export const getSystemOverview = query({
  handler: async (ctx) => {
    await requireUser(ctx, "admin", "r");

    const users = await ctx.db.query("users").collect();
    const staff = await ctx.db.query("staff").collect();
    const departments = await ctx.db.query("departments").collect();
    const rooms = await ctx.db.query("rooms").collect();
    const auditLogs = await ctx.db.query("auditLogs").collect();

    const byRole = new Map<string, number>();
    for (const u of users) byRole.set(u.role, (byRole.get(u.role) ?? 0) + 1);

    return {
      users: users.length,
      activeUsers: users.filter((u) => u.isActive).length,
      staff: staff.length,
      departments: departments.filter((d) => d.isActive).length,
      rooms: rooms.length,
      beds: rooms.reduce((sum, r) => sum + r.capacity, 0),
      auditEntries: auditLogs.length,
      byRole: [...byRole.entries()].map(([role, count]) => ({ role, count })).sort((a, b) => b.count - a.count),
    };
  },
});
