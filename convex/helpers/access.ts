import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { hasPermission, type Role } from "../constants";

type Ctx = QueryCtx | MutationCtx;

/** Returns the signed-in user document, or null when there is no session. */
export async function getCurrentUser(ctx: Ctx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  return await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", identity.email ?? ""))
    .first();
}

/** Throws unless the signed-in user holds the given module permission. */
export async function requireUser(
  ctx: Ctx,
  module: string,
  action: "c" | "r" | "u" | "d",
): Promise<Doc<"users">> {
  const user = await getCurrentUser(ctx);
  if (!user) throw new Error("Unauthenticated");
  if (!user.isActive) throw new Error("Forbidden: account is inactive");
  if (!hasPermission(user.role as Role, module, action)) {
    throw new Error("Forbidden: insufficient permissions");
  }
  return user;
}

/** Appends an immutable audit log entry. Never throws into the caller flow. */
export async function recordAudit(
  ctx: MutationCtx,
  entry: {
    action: "create" | "read" | "update" | "delete";
    entityType: string;
    entityId: string;
    userId: Doc<"users">["_id"];
  },
) {
  await ctx.db.insert("auditLogs", {
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    userId: entry.userId,
    timestamp: Date.now(),
  });
}
