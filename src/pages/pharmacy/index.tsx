import { useDeferredValue, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/data/status-badge";
import { SearchInput } from "@/components/data/search-input";
import { EmptyBlock, ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDate } from "@/lib/utils";
import { Pill, Plus } from "lucide-react";
import { listPrescriptions, type ApiPrescriptionStatus } from "@/lib/api/pharmacy";

const STATUS: Record<ApiPrescriptionStatus, string> = { PENDING: "Pending", DISPENSED: "Dispensed", CANCELLED: "Cancelled" };

export default function PharmacyPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canView = canUse(identity, "pharmacy.view");
  const canPrescribe = canUse(identity, "pharmacy.prescribe");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [status, setStatus] = useState<ApiPrescriptionStatus | "">("");
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ["pharmacy", deferred.trim(), status, page],
    queryFn: () => listPrescriptions({ search: deferred.trim() || undefined, status: status || undefined, page, pageSize: 20 }),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Pharmacy" description="Prescriptions and dispensing" />
        <PermissionCard permission="pharmacy.view" />
      </PageContainer>
    );
  }
  const items = query.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / 20));

  return (
    <PageContainer>
      <PageHeader
        title="Pharmacy"
        description="Prescriptions and dispensing"
        actions={canPrescribe ? <Button onClick={() => navigate("/pharmacy/new")}><Plus className="mr-2 h-4 w-4" /> New Prescription</Button> : undefined}
      />
      <Card><CardContent className="flex flex-wrap items-center gap-2 p-4">
        <div className="w-full sm:w-72">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search patient, medicine, number..." />
        </div>
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value as ApiPrescriptionStatus | ""); setPage(1); }} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
          <option value="">All statuses</option>
          {(Object.keys(STATUS) as ApiPrescriptionStatus[]).map((key) => <option key={key} value={key}>{STATUS[key]}</option>)}
        </select>
      </CardContent></Card>
      <div className="mt-4">
        {query.isLoading ? <LoadingBlock /> : query.isError ? (
          <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Could not load prescriptions." />
        ) : items.length === 0 ? (
          <Card><CardContent>
            <EmptyBlock
              icon={<Pill className="h-10 w-10 text-muted-foreground/50" />}
              title="No prescriptions found"
              description="Prescriptions appear here after a doctor writes one."
              action={canPrescribe ? <Button onClick={() => navigate("/pharmacy/new")}>New Prescription</Button> : undefined}
            />
          </CardContent></Card>
        ) : (
          <Card><CardContent className="divide-y p-0">
            {items.map((rx) => (
              <button key={rx.id} type="button" onClick={() => navigate(`/pharmacy/${rx.id}`)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-muted/40">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{rx.patientName}</span>
                    <StatusBadge status={rx.statusKey} />
                    <span className="text-xs text-muted-foreground">{rx.prescriptionNumber}</span>
                  </div>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {rx.items.map((item) => item.medicationName).join(", ") || "No items"} · by {rx.prescribedBy.fullName}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">{formatDate(rx.createdAt)}</span>
              </button>
            ))}
          </CardContent></Card>
        )}
      </div>
      {totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
