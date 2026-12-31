import { query } from "../_generated/server";
import { getCurrentUser, requireUser } from "../helpers/access";

function startOfMonth(offsetMonths = 0) {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() + offsetMonths);
  return d;
}

export const getOperationalReport = query({
  handler: async (ctx) => {
    await requireUser(ctx, "reports", "r");

    const patients = await ctx.db.query("patients").collect();
    const appointments = await ctx.db.query("appointments").collect();
    const admissions = await ctx.db.query("bedAssignments").collect();
    const rooms = await ctx.db.query("rooms").collect();
    const departments = await ctx.db.query("departments").collect();
    const labs = await ctx.db.query("labOrders").collect();
    const scans = await ctx.db.query("radiologyOrders").collect();

    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = dayStart.getTime() + 24 * 60 * 60 * 1000;

    const totalBeds = rooms.reduce((sum, r) => sum + r.capacity, 0);
    const occupiedBeds = rooms.reduce((sum, r) => sum + r.occupiedBeds, 0);

    return {
      patients: {
        total: patients.length,
        active: patients.filter((p) => p.status === "active").length,
        newThisMonth: patients.filter((p) => p.registrationDate >= startOfMonth().getTime()).length,
      },
      appointments: {
        today: appointments.filter((a) => a.scheduledDate >= dayStart.getTime() && a.scheduledDate < dayEnd).length,
        upcoming: appointments.filter((a) => a.scheduledDate >= dayStart.getTime() && a.status === "scheduled").length,
        completed: appointments.filter((a) => a.status === "completed").length,
        cancelled: appointments.filter((a) => a.status === "cancelled" || a.status === "no_show").length,
      },
      beds: {
        totalBeds,
        occupiedBeds,
        freeBeds: Math.max(0, totalBeds - occupiedBeds),
        occupancyRate: totalBeds === 0 ? 0 : Math.round((occupiedBeds / totalBeds) * 100),
        activeAdmissions: admissions.filter((a) => a.status === "active").length,
      },
      departments: departments.filter((d) => d.isActive).length,
      pending: {
        lab: labs.filter((o) => o.status !== "completed" && o.status !== "cancelled").length,
        radiology: scans.filter((o) => o.status !== "completed" && o.status !== "cancelled").length,
      },
    };
  },
});

export const getFinancialReport = query({
  handler: async (ctx) => {
    await requireUser(ctx, "reports", "r");

    const invoices = await ctx.db.query("billingInvoices").collect();
    const payments = await ctx.db.query("payments").collect();
    const claims = await ctx.db.query("insuranceClaims").collect();

    const live = invoices.filter((i) => i.status !== "cancelled" && i.status !== "refunded" && i.status !== "draft");

    const months = Array.from({ length: 6 }, (_, i) => startOfMonth(-5 + i));
    const series = months.map((m) => {
      const next = new Date(m);
      next.setMonth(next.getMonth() + 1);
      const inMonth = (t: number) => t >= m.getTime() && t < next.getTime();

      return {
        month: m.toLocaleString("en-US", { month: "short", year: "2-digit" }),
        invoiced: live.filter((i) => inMonth(i._creationTime)).reduce((s, i) => s + i.totalAmount, 0),
        collected: payments.filter((p) => inMonth(p.paymentDate)).reduce((s, p) => s + p.amount, 0),
      };
    });

    const byCategory = new Map<string, number>();
    for (const invoice of live) {
      for (const item of invoice.items) {
        byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + item.total);
      }
    }

    return {
      totalInvoiced: live.reduce((s, i) => s + i.totalAmount, 0),
      totalCollected: payments.reduce((s, p) => s + p.amount, 0),
      outstanding: live.reduce((s, i) => s + i.balanceDue, 0),
      thisMonthInvoiced: series[series.length - 1]?.invoiced ?? 0,
      thisMonthCollected: series[series.length - 1]?.collected ?? 0,
      insurancePending: claims.filter((c) => c.status === "submitted" || c.status === "under_review").length,
      series,
      revenueByCategory: [...byCategory.entries()]
        .map(([category, total]) => ({ category, total }))
        .sort((a, b) => b.total - a.total),
    };
  },
});

export const getClinicalReport = query({
  handler: async (ctx) => {
    await requireUser(ctx, "reports", "r");

    const records = await ctx.db.query("medicalRecords").collect();
    const labs = await ctx.db.query("labOrders").collect();
    const scans = await ctx.db.query("radiologyOrders").collect();
    const prescriptions = await ctx.db.query("prescriptions").collect();
    const appointments = await ctx.db.query("appointments").collect();

    const monthStart = startOfMonth().getTime();

    const diagnosisCount = new Map<string, number>();
    for (const r of records) {
      if (r.diagnosis?.trim()) {
        const key = r.diagnosis.trim();
        diagnosisCount.set(key, (diagnosisCount.get(key) ?? 0) + 1);
      }
    }

    const testCount = new Map<string, number>();
    for (const o of labs) {
      testCount.set(o.testType, (testCount.get(o.testType) ?? 0) + 1);
    }

    return {
      recordsThisMonth: records.filter((r) => r.createdAt >= monthStart).length,
      recordsTotal: records.length,
      byRecordType: [...new Set(records.map((r) => r.recordType))].map((type) => ({
        type,
        count: records.filter((r) => r.recordType === type).length,
      })),
      topDiagnoses: [...diagnosisCount.entries()]
        .map(([diagnosis, count]) => ({ diagnosis, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      topTests: [...testCount.entries()]
        .map(([test, count]) => ({ test, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      lab: {
        total: labs.length,
        pending: labs.filter((o) => o.status === "ordered" || o.status === "sample_collected").length,
        abnormal: labs.filter((o) => o.isAbnormal).length,
      },
      radiology: {
        total: scans.length,
        pending: scans.filter((o) => o.status !== "completed" && o.status !== "cancelled").length,
      },
      prescriptions: {
        active: prescriptions.filter((p) => p.status === "active").length,
        dispensed: prescriptions.filter((p) => p.status === "dispensed").length,
      },
      appointmentStatus: ["scheduled", "confirmed", "in_progress", "completed", "cancelled", "no_show"].map((status) => ({
        status,
        count: appointments.filter((a) => a.status === status).length,
      })),
    };
  },
});

export const listGeneratedReports = query({
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return [];

    const reports = await ctx.db.query("reports").collect();
    const users = await ctx.db.query("users").collect();
    const userMap = new Map(users.map((u) => [u._id, u]));

    return reports
      .sort((a, b) => b.generatedAt - a.generatedAt)
      .slice(0, 25)
      .map((r) => ({ ...r, generatedByName: userMap.get(r.generatedById)?.name ?? "Unknown" }));
  },
});
