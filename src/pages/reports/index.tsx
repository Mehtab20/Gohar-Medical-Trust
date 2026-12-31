import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/data/stat-card";
import { ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { toDateInput } from "@/lib/api/appointments";
import { getReportOverview } from "@/lib/api/reports";
import { Users, Calendar, BedDouble, FlaskConical, Receipt, Package, UserCog, FileText } from "lucide-react";

export default function ReportsPage() {
  const identity = useIdentity();
  const canView = canUse(identity, "reports.view");
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [from, setFrom] = useState(toDateInput(monthStart));
  const [to, setTo] = useState(toDateInput(now));

  const query = useQuery({
    queryKey: ["reports", "overview", from, to],
    queryFn: () => getReportOverview({ from, to }),
    enabled: canView && Boolean(from) && Boolean(to),
    retry: false,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Reports" description="Operational, clinical and financial summary" />
        <PermissionCard permission="reports.view" />
      </PageContainer>
    );
  }

  const r = query.data;

  return (
    <PageContainer>
      <PageHeader title="Reports" description="Operational, clinical and financial summary" />
      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1">
            <label htmlFor="report-from" className="text-xs font-medium">From</label>
            <input id="report-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
          </div>
          <div className="space-y-1">
            <label htmlFor="report-to" className="text-xs font-medium">To</label>
            <input id="report-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
          </div>
        </CardContent>
      </Card>

      {query.isLoading ? <LoadingBlock /> : query.isError || !r ? (
        <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Could not load the report." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Patients (total)" value={r.patients.total} hint={`${r.patients.new} new in period`} icon={<Users className="h-4 w-4" />} tone="bg-blue-50 text-blue-600" />
            <StatCard label="Appointments" value={r.appointments.total} hint={`${r.appointments.completed} completed · ${r.appointments.cancelled} cancelled · ${r.appointments.noShow} no-show`} icon={<Calendar className="h-4 w-4" />} tone="bg-indigo-50 text-indigo-600" />
            <StatCard label="Active admissions" value={r.admissions.active} hint={`${r.admissions.inPeriod} in period · ${r.admissions.discharged} discharged`} icon={<BedDouble className="h-4 w-4" />} tone="bg-emerald-50 text-emerald-600" />
            <StatCard label="Medical records" value={r.medicalRecords.total} hint="Notes in period" icon={<FileText className="h-4 w-4" />} />
            <StatCard label="Lab orders" value={r.laboratory.total} hint={`${r.laboratory.completed} completed · ${r.laboratory.pending} pending`} icon={<FlaskConical className="h-4 w-4" />} tone="bg-amber-50 text-amber-600" />
            <StatCard label="Imaging orders" value={r.radiology.total} hint={`${r.radiology.completed} completed · ${r.radiology.pending} pending`} icon={<FlaskConical className="h-4 w-4" />} tone="bg-cyan-50 text-cyan-600" />
            <StatCard label="Prescriptions" value={r.prescriptions.total} hint={`${r.prescriptions.dispensed} dispensed · ${r.prescriptions.pending} pending`} icon={<Package className="h-4 w-4" />} tone="bg-purple-50 text-purple-600" />
            <StatCard label="Staff (active)" value={r.staff.active} hint={`${r.staff.total} total · ${r.departments} departments`} icon={<UserCog className="h-4 w-4" />} tone="bg-slate-50 text-slate-600" />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Receipt className="h-4 w-4" /> Billing</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>Invoices in period: <span className="font-medium">{r.billing.invoices}</span></p>
                <p>Total billed: <span className="font-medium">PKR {r.billing.totalBilled}</span></p>
                <p>Collected in period: <span className="font-medium">PKR {r.billing.collected}</span></p>
                <p>Outstanding (all open): <span className="font-medium text-red-600">PKR {r.billing.outstanding}</span></p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Package className="h-4 w-4" /> Inventory</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>Items: <span className="font-medium">{r.inventory.items}</span></p>
                <p>Low stock: <span className="font-medium text-amber-600">{r.inventory.lowStock}</span></p>
                <p>Out of stock: <span className="font-medium text-red-600">{r.inventory.outOfStock}</span></p>
                <p>Stock value: <span className="font-medium">PKR {r.inventory.stockValue}</span></p>
              </CardContent>
            </Card>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Totals reflect records your role can read under database row level security.
          </p>
        </>
      )}
    </PageContainer>
  );
}
