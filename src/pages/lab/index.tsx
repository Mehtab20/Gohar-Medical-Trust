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
import { FlaskConical, Plus } from "lucide-react";
import { LAB_STATUS_LABELS, listLabOrders, type ApiLabStatus } from "@/lib/api/lab";

export default function LabPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canView = canUse(identity, "laboratory.view");
  const canCreate = canUse(identity, "laboratory.create");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [status, setStatus] = useState<ApiLabStatus | "">("");
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ["lab", deferred.trim(), status, page],
    queryFn: () =>
      listLabOrders({ search: deferred.trim() || undefined, status: status || undefined, page, pageSize: 20 }),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Laboratory" description="Lab orders and results" />
        <PermissionCard permission="laboratory.view" />
      </PageContainer>
    );
  }

  const items = query.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / 20));

  return (
    <PageContainer>
      <PageHeader
        title="Laboratory"
        description="Lab orders and results"
        actions={
          canCreate ? (
            <Button onClick={() => navigate("/lab/new")}>
              <Plus className="mr-2 h-4 w-4" /> New Lab Order
            </Button>
          ) : undefined
        }
      />
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-4">
          <div className="w-full sm:w-72">
            <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search order no, test, patient..." />
          </div>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => { setStatus(e.target.value as ApiLabStatus | ""); setPage(1); }}
            className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
          >
            <option value="">All statuses</option>
            {(Object.keys(LAB_STATUS_LABELS) as ApiLabStatus[]).map((key) => (
              <option key={key} value={key}>{LAB_STATUS_LABELS[key]}</option>
            ))}
          </select>
        </CardContent>
      </Card>
      <div className="mt-4">
        {query.isLoading ? (
          <LoadingBlock />
        ) : query.isError ? (
          <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Could not load lab orders." />
        ) : items.length === 0 ? (
          <Card><CardContent>
            <EmptyBlock
              icon={<FlaskConical className="h-10 w-10 text-muted-foreground/50" />}
              title="No lab orders found"
              description="Lab orders appear here after a doctor creates one."
              action={canCreate ? <Button onClick={() => navigate("/lab/new")}>New Lab Order</Button> : undefined}
            />
          </CardContent></Card>
        ) : (
          <Card><CardContent className="divide-y p-0">
            {items.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => navigate(`/lab/${order.id}`)}
                className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-muted/40"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{order.testName}</span>
                    <StatusBadge status={order.statusKey} />
                    {order.priority !== "ROUTINE" && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{order.priority}</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {order.orderNumber} · {order.patientName} · {order.patient.medicalRecordNumber} · ordered by {order.orderedBy.fullName}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">{formatDate(order.createdAt)}</span>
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
