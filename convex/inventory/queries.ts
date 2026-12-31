import { v } from "convex/values";
import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

const category = v.union(
  v.literal("medication"),
  v.literal("surgical"),
  v.literal("ppe"),
  v.literal("equipment"),
  v.literal("lab_supply"),
  v.literal("general"),
);

const itemStatus = v.union(
  v.literal("in_stock"),
  v.literal("low_stock"),
  v.literal("out_of_stock"),
  v.literal("expired"),
);

export const getInventoryItem = query({
  args: { itemId: v.id("inventoryItems") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return await ctx.db.get(args.itemId);
  },
});

export const listInventoryItems = query({
  args: {
    category: v.optional(category),
    status: v.optional(itemStatus),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx, "inventory", "r");
    const limit = args.limit ?? 200;

    if (args.status) {
      return await ctx.db
        .query("inventoryItems")
        .withIndex("by_status", (q) => q.eq("status", args.status!))
        .take(limit);
    }
    if (args.category) {
      return await ctx.db
        .query("inventoryItems")
        .withIndex("by_category", (q) => q.eq("category", args.category!))
        .take(limit);
    }

    return await ctx.db.query("inventoryItems").take(limit);
  },
});

export const listInventoryTransactions = query({
  args: {
    itemId: v.optional(v.id("inventoryItems")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx, "inventory", "r");
    const transactions = args.itemId
      ? await ctx.db
          .query("inventoryTransactions")
          .withIndex("by_item", (q) => q.eq("itemId", args.itemId!))
          .order("desc")
          .take(args.limit ?? 100)
      : await ctx.db
          .query("inventoryTransactions")
          .withIndex("by_date")
          .order("desc")
          .take(args.limit ?? 100);

    const items = await ctx.db.query("inventoryItems").collect();
    const users = await ctx.db.query("users").collect();
    const itemMap = new Map(items.map((i) => [i._id, i]));
    const userMap = new Map(users.map((u) => [u._id, u]));

    return transactions.map((t) => ({
      ...t,
      itemName: itemMap.get(t.itemId)?.name ?? "Deleted item",
      performedByName: userMap.get(t.performedById)?.name ?? "Unknown user",
    }));
  },
});

export const listSuppliers = query({
  args: { activeOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    await requireUser(ctx, "inventory", "r");
    const suppliers = await ctx.db.query("suppliers").collect();
    return args.activeOnly ? suppliers.filter((s) => s.isActive) : suppliers;
  },
});

export const getInventoryStats = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return { items: 0, inStock: 0, lowStock: 0, outOfStock: 0, expiringSoon: 0, stockValue: 0 };

    const items = await ctx.db.query("inventoryItems").collect();
    const in30Days = Date.now() + 30 * 24 * 60 * 60 * 1000;

    return {
      items: items.length,
      inStock: items.filter((i) => i.status === "in_stock").length,
      lowStock: items.filter((i) => i.status === "low_stock").length,
      outOfStock: items.filter((i) => i.status === "out_of_stock").length,
      expiringSoon: items.filter((i) => i.expiryDate && i.expiryDate <= in30Days && i.expiryDate >= Date.now()).length,
      stockValue: items.reduce((sum, i) => sum + i.currentStock * i.unitPrice, 0),
    };
  },
});

/** Items at or below minimum stock, plus items close to expiry. */
export const listStockAlerts = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return { lowStock: [], expiring: [] };

    const items = await ctx.db.query("inventoryItems").collect();
    const in30Days = Date.now() + 30 * 24 * 60 * 60 * 1000;

    return {
      lowStock: items
        .filter((i) => i.currentStock <= i.minimumStock)
        .sort((a, b) => a.currentStock - b.currentStock),
      expiring: items
        .filter((i) => i.expiryDate && i.expiryDate <= in30Days)
        .sort((a, b) => (a.expiryDate ?? 0) - (b.expiryDate ?? 0)),
    };
  },
});
