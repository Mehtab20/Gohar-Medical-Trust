import { mutation } from "../_generated/server";
import { v } from "convex/values";
import { recordAudit, requireUser } from "../helpers/access";

const claimStatus = v.union(
  v.literal("draft"),
  v.literal("submitted"),
  v.literal("under_review"),
  v.literal("approved"),
  v.literal("denied"),
  v.literal("partially_approved"),
);

const invoiceItem = v.object({
  description: v.string(),
  quantity: v.number(),
  unitPrice: v.number(),
  total: v.number(),
  category: v.string(),
  code: v.optional(v.string()),
});

// ── Invoice mutations ────────────────────────────────────────────────────────

function computeTotals(items: { quantity: number; unitPrice: number }[], taxPercent: number, discountAmount: number) {
  const subtotal = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const taxAmount = Math.round(subtotal * (taxPercent / 100));
  const totalAmount = Math.max(0, subtotal + taxAmount - discountAmount);
  return { subtotal, taxAmount, totalAmount };
}

export const createInvoice = mutation({
  args: {
    patientId: v.id("patients"),
    appointmentId: v.optional(v.id("appointments")),
    items: v.array(invoiceItem),
    taxPercent: v.number(),
    discountAmount: v.number(),
    dueDate: v.number(),
    issueNow: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "billing", "c");
    if (args.items.length === 0) throw new Error("Add at least one invoice item");
    if (args.discountAmount < 0) throw new Error("Discount cannot be negative");

    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found");

    const items = args.items.map((i) => ({
      ...i,
      total: Math.round(i.quantity * i.unitPrice),
    }));
    const { subtotal, taxAmount, totalAmount } = computeTotals(items, args.taxPercent, args.discountAmount);
    if (totalAmount <= 0) throw new Error("Invoice total must be greater than zero");

    const year = new Date().getFullYear();
    const count = (await ctx.db.query("billingInvoices").collect()).length + 1;
    const invoiceNumber = `INV-${year}-${String(count).padStart(5, "0")}`;

    const id = await ctx.db.insert("billingInvoices", {
      invoiceNumber,
      patientId: args.patientId,
      appointmentId: args.appointmentId,
      items,
      subtotal,
      taxAmount,
      discountAmount: args.discountAmount,
      totalAmount,
      insuranceClaimed: false,
      patientResponsibility: totalAmount,
      amountPaid: 0,
      balanceDue: totalAmount,
      status: args.issueNow ? "issued" : "draft",
      dueDate: args.dueDate,
      issuedBy: user._id,
    });

    await recordAudit(ctx, { action: "create", entityType: "billingInvoices", entityId: id, userId: user._id });
    return id;
  },
});

export const updateInvoice = mutation({
  args: {
    invoiceId: v.id("billingInvoices"),
    items: v.array(invoiceItem),
    taxPercent: v.number(),
    discountAmount: v.number(),
    dueDate: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "billing", "u");
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (invoice.status !== "draft" && invoice.status !== "issued") {
      throw new Error("Only draft or issued invoices with no payment can be edited");
    }
    if (invoice.amountPaid > 0) throw new Error("Invoices with payments cannot be edited");

    const items = args.items.map((i) => ({ ...i, total: Math.round(i.quantity * i.unitPrice) }));
    if (items.length === 0) throw new Error("Add at least one invoice item");
    const { subtotal, taxAmount, totalAmount } = computeTotals(items, args.taxPercent, args.discountAmount);

    await ctx.db.patch(args.invoiceId, {
      items,
      subtotal,
      taxAmount,
      discountAmount: args.discountAmount,
      totalAmount,
      patientResponsibility: totalAmount,
      balanceDue: totalAmount,
      dueDate: args.dueDate,
    });

    await recordAudit(ctx, { action: "update", entityType: "billingInvoices", entityId: args.invoiceId, userId: user._id });
  },
});

export const issueInvoice = mutation({
  args: { invoiceId: v.id("billingInvoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "billing", "u");
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (invoice.status !== "draft") throw new Error("Only draft invoices can be issued");

    await ctx.db.patch(args.invoiceId, { status: "issued" });
    await recordAudit(ctx, { action: "update", entityType: "billingInvoices", entityId: args.invoiceId, userId: user._id });
  },
});

export const cancelInvoice = mutation({
  args: { invoiceId: v.id("billingInvoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "billing", "d");
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (invoice.amountPaid > 0) throw new Error("Refund the payment before cancelling this invoice");

    await ctx.db.patch(args.invoiceId, { status: "cancelled", balanceDue: 0 });
    await recordAudit(ctx, { action: "update", entityType: "billingInvoices", entityId: args.invoiceId, userId: user._id });
  },
});

export const recordPayment = mutation({
  args: {
    invoiceId: v.id("billingInvoices"),
    amount: v.number(),
    paymentMethod: v.union(
      v.literal("cash"),
      v.literal("card"),
      v.literal("bank_transfer"),
      v.literal("insurance"),
      v.literal("online"),
    ),
    transactionReference: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "billing", "c");
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (invoice.status === "cancelled" || invoice.status === "refunded") {
      throw new Error("Cannot take payment for a closed invoice");
    }
    if (invoice.status === "draft") throw new Error("Issue the invoice before taking payment");
    if (args.amount <= 0) throw new Error("Payment amount must be greater than zero");
    if (args.amount > invoice.balanceDue) {
      throw new Error(`Payment exceeds balance due of ${invoice.balanceDue}`);
    }

    const amountPaid = invoice.amountPaid + args.amount;
    const balanceDue = invoice.totalAmount - amountPaid;

    await ctx.db.insert("payments", {
      invoiceId: args.invoiceId,
      patientId: invoice.patientId,
      amount: args.amount,
      paymentMethod: args.paymentMethod,
      transactionReference: args.transactionReference,
      paymentDate: Date.now(),
      receivedBy: user._id,
      notes: args.notes,
    });

    await ctx.db.patch(args.invoiceId, {
      amountPaid,
      balanceDue,
      status: balanceDue <= 0 ? "paid" : "partial_paid",
    });

    await recordAudit(ctx, { action: "create", entityType: "payments", entityId: args.invoiceId, userId: user._id });
  },
});

export const refundInvoice = mutation({
  args: { invoiceId: v.id("billingInvoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "billing", "u");
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (invoice.amountPaid === 0) throw new Error("This invoice has no payment to refund");

    await ctx.db.patch(args.invoiceId, { status: "refunded", balanceDue: 0 });
    await recordAudit(ctx, { action: "update", entityType: "billingInvoices", entityId: args.invoiceId, userId: user._id });
  },
});

// ── Insurance claims ─────────────────────────────────────────────────────────

export const createInsuranceClaim = mutation({
  args: {
    invoiceId: v.id("billingInvoices"),
    insuranceProvider: v.string(),
    policyNumber: v.string(),
    claimAmount: v.number(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "billing", "c");
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice) throw new Error("Invoice not found");
    if (args.claimAmount <= 0) throw new Error("Claim amount must be greater than zero");

    const year = new Date().getFullYear();
    const count = (await ctx.db.query("insuranceClaims").collect()).length + 1;

    const id = await ctx.db.insert("insuranceClaims", {
      patientId: invoice.patientId,
      invoiceId: args.invoiceId,
      claimNumber: `CLM-${year}-${String(count).padStart(4, "0")}`,
      insuranceProvider: args.insuranceProvider,
      policyNumber: args.policyNumber,
      claimAmount: args.claimAmount,
      status: "submitted",
      submittedDate: Date.now(),
      documents: [],
      notes: args.notes,
    });

    await ctx.db.patch(args.invoiceId, { insuranceClaimed: true });

    await recordAudit(ctx, { action: "create", entityType: "insuranceClaims", entityId: id, userId: user._id });
    return id;
  },
});

export const updateClaimStatus = mutation({
  args: {
    claimId: v.id("insuranceClaims"),
    status: claimStatus,
    approvedAmount: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "billing", "u");
    const claim = await ctx.db.get(args.claimId);
    if (!claim) throw new Error("Claim not found");

    await ctx.db.patch(args.claimId, {
      status: args.status,
      approvedAmount: args.approvedAmount,
      notes: args.notes ?? claim.notes,
      responseDate: Date.now(),
    });

    if ((args.status === "approved" || args.status === "partially_approved") && args.approvedAmount) {
      const invoice = await ctx.db.get(claim.invoiceId);
      if (invoice) {
        const patientResponsibility = Math.max(0, invoice.totalAmount - args.approvedAmount);
        await ctx.db.patch(claim.invoiceId, {
          insuranceApprovedAmount: args.approvedAmount,
          patientResponsibility,
        });
      }
    }

    await recordAudit(ctx, { action: "update", entityType: "insuranceClaims", entityId: args.claimId, userId: user._id });
  },
});
