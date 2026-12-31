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
import { Package, Plus } from "lucide-react";
import {
  getInventoryOverview,
  listInventoryItems,
  type ApiInventoryCategory,
} from "@/lib/api/inventory";

const CATEGORIES: ApiInventoryCategory[] = ["MEDICATION", "SURGICAL", "PPE", "EQUIPMENT", "LAB_SUPPLY", "GENERAL"];

export default function InventoryPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canView = canUse(identity, "inventory.view");
  const canManage = canUse(identity, "inventory.manage_items");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [category, setCategory] = useState<ApiInventoryCategory | "">("");
  const [stock, setStock] = useState<"all" | "low" | "out">("all");
  const [page, setPage] = useState(1);

  const overviewQuery = useQuery({ queryKey: ["inventory", "overview"], queryFn: getInventoryOverview, enabled: canView, retry: false });
  const query = useQuery({
    queryKey: ["inventory", "items", deferred.trim(), category, stock, page],
    queryFn: () => listInventoryItems({ search: deferred.trim() || undefined, category: category || undefined, stock, page, pageSize: 20 }),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Inventory" description="Stock, suppliers and procurement" />
        <PermissionCard permission="inventory.view" />
      </PageContainer>
    );
  }
  const overview = overviewQuery.data;
  const items = query.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / 20));

  return (
    <PageContainer>
      <PageHeader
        title="Inventory"
        description="Stock, suppliers and procurement"
        actions={canManage ? <Button onClick={() => navigate("/inventory/new")}><Plus className="mr-2 h-4 w-4" /> New Item</Button> : undefined}
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Items" value={overview ? overview.totalItems : "…"} icon={<Package className="h-4 w-4" />} />
        <StatCard label="Low stock" value={overview ? overview.lowStock : "…"} icon={<Package className="h-4 w-4" />} tone="bg-amber-50 text-amber-600" />
        <StatCard label="Out of stock" value={overview ? overview.outOfStock : "…"} icon={<Package className="h-4 w-4" />} tone="bg-red-50 text-red-600" />
        <StatCard label="Stock value" value={overview ? `PKR ${overview.stockValue}` : "…"} icon={<Package className="h-4 w-4" />} tone="bg-green-50 text-green-600" />
      </div>
      <Card><CardContent className="flex flex-wrap items-center gap-2 p-4">
        <div className="w-full sm:w-72">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search item name or code..." />
        </div>
        <select aria-label="Filter by category" value={category} onChange={(e) => { setCategory(e.target.value as ApiInventoryCategory | ""); setPage(1); }} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
        </select>
        <select aria-label="Filter by stock level" value={stock} onChange={(e) => { setStock(e.target.value as "all" | "low" | "out"); setPage(1); }} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
          <option value="all">All stock</option>
          <option value="low">Low stock</option>
          <option value="out">Out of stock</option>
        </select>
        <Button variant="outline" size="sm" onClick={() => navigate("/inventory/new?suppliers=1")}>Suppliers</Button>
      </CardContent></Card>
      <div className="mt-4">
        {query.isLoading ? <LoadingBlock /> : query.isError ? (
          <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Could not load inventory." />
        ) : items.length === 0 ? (
          <Card><CardContent>
            <EmptyBlock
              icon={<Package className="h-10 w-10 text-muted-foreground/50" />}
              title="No inventory items found"
              description="Add items to track stock, prices and suppliers."
              action={canManage ? <Button onClick={() => navigate("/inventory/new")}>New Item</Button> : undefined}
            />
          </CardContent></Card>
        ) : (
          <Card><CardContent className="divide-y p-0">
            {items.map((item) => (
              <button key={item.id} type="button" onClick={() => navigate(`/inventory/${item.id}`)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-muted/40">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{item.name}</span>
                    <StatusBadge status={item.statusKey} />
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground capitalize">{item.category.replace(/_/g, " ").toLowerCase()}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{item.code} · {item.supplier?.name ?? "No supplier"} · PKR {item.unitPrice} / {item.unit}</p>
                </div>
                <div className="text-right text-sm">
                  <p className="font-medium">{item.quantityOnHand} {item.unit}</p>
                  <p className="text-xs text-muted-foreground">Reorder at {item.reorderLevel}</p>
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
