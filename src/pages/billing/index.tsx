import { useDeferredValue, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/data/status-badge";
import { StatCard } from "@/components/data/stat-card";
import { SearchInput } from "@/components/data/search-input";
import { EmptyBlock, ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDate } from "@/lib/utils";
import { Receipt, Plus } from "lucide-react";
import { getBillingOverview, listInvoices, type ApiInvoiceStatus } from "@/lib/api/billing";

const STATUSES: ApiInvoiceStatus[] = ["DRAFT", "ISSUED", "PARTIAL_PAID", "PAID", "OVERDUE", "CANCELLED", "REFUNDED"];

export default function BillingPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canView = canUse(identity, "billing.view");
  const canCreate = canUse(identity, "billing.create");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [status, setStatus] = useState<ApiInvoiceStatus | "">("");
  const [page, setPage] = useState(1);

  const overviewQuery = useQuery({ queryKey: ["billing", "overview"], queryFn: getBillingOverview, enabled: canView, retry: false });
  const query = useQuery({
    queryKey: ["billing", "list", deferred.trim(), status, page],
    queryFn: () => listInvoices({ search: deferred.trim() || undefined, status: status || undefined, page, pageSize: 20 }),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Billing" description="Invoices and payments" />
        <PermissionCard permission="billing.view" />
      </PageContainer>
    );
  }
  const items = query.data?.items ?? [];
  const overview = overviewQuery.data;
  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / 20));

  return (
    <PageContainer>
      <PageHeader
        title="Billing"
        description="Invoices and payments"
        actions={canCreate ? <Button onClick={() => navigate("/billing/new")}><Plus className="mr-2 h-4 w-4" /> New Invoice</Button> : undefined}
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Outstanding balance" value={overview ? `PKR ${overview.outstanding}` : "…"} icon={<Receipt className="h-4 w-4" />} tone="bg-red-50 text-red-600" />
        <StatCard label="Collected today" value={overview ? `PKR ${overview.collectedToday}` : "…"} icon={<Receipt className="h-4 w-4" />} tone="bg-green-50 text-green-600" />
        <StatCard label="Invoices" value={overview ? overview.total : "…"} icon={<Receipt className="h-4 w-4" />} />
        <StatCard label="Paid invoices" value={overview ? overview.paid : "…"} icon={<Receipt className="h-4 w-4" />} tone="bg-blue-50 text-blue-600" />
      </div>
      <Card><CardContent className="flex flex-wrap items-center gap-2 p-4">
        <div className="w-full sm:w-72">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search invoice no, patient..." />
        </div>
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value as ApiInvoiceStatus | ""); setPage(1); }} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
          <option value="">All statuses</option>
          {STATUSES.map((key) => <option key={key} value={key}>{key.replace(/_/g, " ")}</option>)}
        </select>
      </CardContent></Card>
      <div className="mt-4">
        {query.isLoading ? <LoadingBlock /> : query.isError ? (
          <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Could not load invoices." />
        ) : items.length === 0 ? (
          <Card><CardContent>
            <EmptyBlock
              icon={<Receipt className="h-10 w-10 text-muted-foreground/50" />}
              title="No invoices found"
              description="Create an invoice for a patient to start billing."
              action={canCreate ? <Button onClick={() => navigate("/billing/new")}>New Invoice</Button> : undefined}
            />
          </CardContent></Card>
        ) : (
          <Card><CardContent className="divide-y p-0">
            {items.map((invoice) => (
              <button key={invoice.id} type="button" onClick={() => navigate(`/billing/${invoice.id}`)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-muted/40">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{invoice.invoiceNumber}</span>
                    <StatusBadge status={invoice.statusKey} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{invoice.patientName} · {invoice.patient.medicalRecordNumber} · {formatDate(invoice.createdAt)}</p>
                </div>
                <div className="text-right text-sm">
                  <p className="font-medium">PKR {invoice.totalAmount}</p>
                  <p className="text-xs text-muted-foreground">Paid {invoice.paidAmount} · Due {invoice.balance}</p>
                </div>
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
