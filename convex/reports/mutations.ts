import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { recordAudit, requireUser } from "../helpers/access";

/** Stores a snapshot of a generated report so it can be reviewed later. */
export const saveReport = mutation({
  args: {
    name: v.string(),
    type: v.union(
      v.literal("financial"),
      v.literal("clinical"),
      v.literal("operational"),
      v.literal("custom"),
    ),
    summary: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "reports", "c");
    if (!args.name.trim()) throw new Error("Report name is required");

    const id = await ctx.db.insert("reports", {
      name: args.name.trim(),
      type: args.type,
      parameters: { summary: args.summary },
      generatedById: user._id,
      generatedAt: Date.now(),
      status: "completed",
    });

    await recordAudit(ctx, { action: "create", entityType: "reports", entityId: id, userId: user._id });
    return id;
  },
});
