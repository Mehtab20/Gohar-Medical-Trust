import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { recordAudit, requireUser } from "../helpers/access";

const category = v.union(
  v.literal("medication"),
  v.literal("surgical"),
  v.literal("ppe"),
  v.literal("equipment"),
  v.literal("lab_supply"),
  v.literal("general"),
);

const addressValidator = v.object({
  street: v.string(),
  city: v.string(),
  state: v.string(),
  zipCode: v.string(),
  country: v.string(),
});

function stockStatus(currentStock: number, minimumStock: number, expiryDate?: number) {
  if (expiryDate && expiryDate < Date.now()) return "expired" as const;
  if (currentStock <= 0) return "out_of_stock" as const;
  if (currentStock <= minimumStock) return "low_stock" as const;
  return "in_stock" as const;
}

export const createInventoryItem = mutation({
  args: {
    itemCode: v.string(),
    name: v.string(),
    category,
    departmentId: v.optional(v.id("departments")),
    supplierId: v.optional(v.id("suppliers")),
    unitOfMeasure: v.string(),
    unitPrice: v.number(),
    sellingPrice: v.number(),
    currentStock: v.number(),
    minimumStock: v.number(),
    maximumStock: v.number(),
    batchNumber: v.optional(v.string()),
    expiryDate: v.optional(v.number()),
    location: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "inventory", "c");
    if (!args.name.trim()) throw new Error("Item name is required");
    if (args.unitPrice < 0 || args.sellingPrice < 0) throw new Error("Prices cannot be negative");
    if (args.minimumStock < 0) throw new Error("Minimum stock cannot be negative");

    const existing = await ctx.db
      .query("inventoryItems")
      .withIndex("by_code", (q) => q.eq("itemCode", args.itemCode.trim()))
      .first();
    if (existing) throw new Error(`Item code ${args.itemCode} already exists`);

    const id = await ctx.db.insert("inventoryItems", {
      ...args,
      itemCode: args.itemCode.trim(),
      name: args.name.trim(),
      status: stockStatus(args.currentStock, args.minimumStock, args.expiryDate),
    });

    if (args.currentStock > 0) {
      await ctx.db.insert("inventoryTransactions", {
        itemId: id,
        type: "purchase",
        quantity: args.currentStock,
        unitPrice: args.unitPrice,
        totalPrice: args.unitPrice * args.currentStock,
        performedById: user._id,
        notes: "Opening stock",
        transactionDate: Date.now(),
      });
    }

    await recordAudit(ctx, { action: "create", entityType: "inventoryItems", entityId: id, userId: user._id });
    return id;
  },
});

export const updateInventoryItem = mutation({
  args: {
    itemId: v.id("inventoryItems"),
    name: v.string(),
    category,
    departmentId: v.optional(v.id("departments")),
    supplierId: v.optional(v.id("suppliers")),
    unitOfMeasure: v.string(),
    unitPrice: v.number(),
    sellingPrice: v.number(),
    minimumStock: v.number(),
    maximumStock: v.number(),
    batchNumber: v.optional(v.string()),
    expiryDate: v.optional(v.number()),
    location: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "inventory", "u");
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new Error("Item not found");

    const { itemId, ...patch } = args;
    await ctx.db.patch(itemId, {
      ...patch,
      status: stockStatus(item.currentStock, args.minimumStock, args.expiryDate),
    });

    await recordAudit(ctx, { action: "update", entityType: "inventoryItems", entityId: itemId, userId: user._id });
  },
});

/** Records a stock movement and keeps currentStock plus stock status in sync. */
export const recordStockTransaction = mutation({
  args: {
    itemId: v.id("inventoryItems"),
    type: v.union(
      v.literal("purchase"),
      v.literal("sale"),
      v.literal("transfer"),
      v.literal("adjustment"),
      v.literal("expiry"),
    ),
    quantity: v.number(),
    unitPrice: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "inventory", "u");
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new Error("Item not found");
    if (args.quantity === 0) throw new Error("Quantity cannot be zero");

    const signed =
      args.type === "purchase"
        ? Math.abs(args.quantity)
        : args.type === "adjustment"
          ? args.quantity
          : -Math.abs(args.quantity);

    const nextStock = item.currentStock + signed;
    if (nextStock < 0) throw new Error(`Not enough stock: ${item.currentStock} ${item.unitOfMeasure} available`);

    const unitPrice = args.unitPrice ?? item.unitPrice;

    await ctx.db.insert("inventoryTransactions", {
      itemId: args.itemId,
      type: args.type,
      quantity: signed,
      unitPrice,
      totalPrice: Math.abs(signed) * unitPrice,
      performedById: user._id,
      notes: args.notes,
      transactionDate: Date.now(),
    });

    await ctx.db.patch(args.itemId, {
      currentStock: nextStock,
      status: stockStatus(nextStock, item.minimumStock, item.expiryDate),
    });

    await recordAudit(ctx, { action: "create", entityType: "inventoryTransactions", entityId: args.itemId, userId: user._id });
  },
});

export const deleteInventoryItem = mutation({
  args: { itemId: v.id("inventoryItems") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "inventory", "d");
    const movements = await ctx.db
      .query("inventoryTransactions")
      .withIndex("by_item", (q) => q.eq("itemId", args.itemId))
      .first();
    if (movements) throw new Error("Items with stock history cannot be deleted. Set stock to zero instead.");

    await ctx.db.delete(args.itemId);
    await recordAudit(ctx, { action: "delete", entityType: "inventoryItems", entityId: args.itemId, userId: user._id });
  },
});

export const createSupplier = mutation({
  args: {
    name: v.string(),
    contactPerson: v.optional(v.string()),
    phone: v.string(),
    email: v.optional(v.string()),
    address: addressValidator,
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "inventory", "c");
    if (!args.name.trim()) throw new Error("Supplier name is required");

    const id = await ctx.db.insert("suppliers", { ...args, isActive: true });
    await recordAudit(ctx, { action: "create", entityType: "suppliers", entityId: id, userId: user._id });
    return id;
  },
});

export const updateSupplier = mutation({
  args: {
    supplierId: v.id("suppliers"),
    name: v.string(),
    contactPerson: v.optional(v.string()),
    phone: v.string(),
    email: v.optional(v.string()),
    address: addressValidator,
    isActive: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "inventory", "u");
    const { supplierId, ...patch } = args;
    await ctx.db.patch(supplierId, patch);
    await recordAudit(ctx, { action: "update", entityType: "suppliers", entityId: supplierId, userId: user._id });
  },
});
