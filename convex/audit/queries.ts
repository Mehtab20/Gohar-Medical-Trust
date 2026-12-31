import { v } from "convex/values";
import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

export const listAuditLogs = query({
  args: {
    entityType: v.optional(v.string()),
    userId: v.optional(v.id("users")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx, "auditLogs", "r");

    let logs;
    if (args.userId) {
      logs = await ctx.db
        .query("auditLogs")
        .withIndex("by_user", (q) => q.eq("userId", args.userId!))
        .order("desc")
        .take(args.limit ?? 100);
    } else {
      logs = await ctx.db
        .query("auditLogs")
        .withIndex("by_timestamp")
        .order("desc")
        .take(args.limit ?? 200);
    }

    const users = await ctx.db.query("users").collect();
    const userMap = new Map(users.map((u) => [u._id, u]));

    const rows = logs.map((l) => ({
      ...l,
      userName: userMap.get(l.userId)?.name ?? "Unknown user",
      userRole: userMap.get(l.userId)?.role ?? "unknown",
    }));

    return args.entityType ? rows.filter((r) => r.entityType === args.entityType) : rows;
  },
});

export const getAuditStats = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return { total: 0, today: 0, creates: 0, updates: 0, deletes: 0 };

    const logs = await ctx.db.query("auditLogs").collect();
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);

    return {
      total: logs.length,
      today: logs.filter((l) => l.timestamp >= dayStart.getTime()).length,
      creates: logs.filter((l) => l.action === "create").length,
      updates: logs.filter((l) => l.action === "update").length,
      deletes: logs.filter((l) => l.action === "delete").length,
    };
  },
});
