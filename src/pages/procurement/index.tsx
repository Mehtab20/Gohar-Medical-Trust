import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/data/stat-card";
import { StatusBadge } from "@/components/data/status-badge";
import { ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDate } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api/http";
import { ClipboardList, PackageCheck, Plus, Send, Truck, XCircle, Trash2 } from "lucide-react";
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  getProcurementOverview,
  listPurchaseOrders,
  markPurchaseOrderOrdered,
  receivePurchaseOrder,
  type ApiPurchaseOrder,
  type PurchaseOrderStatus,
} from "@/lib/api/procurement";
import { listInventoryItems, listSuppliers } from "@/lib/api/inventory";

const STATUS_FILTERS: Array<{ value: PurchaseOrderStatus | ""; label: string }> = [
  { value: "", label: "All" },
  { value: "DRAFT", label: "Draft" },
  { value: "ORDERED", label: "Ordered" },
  { value: "RECEIVED", label: "Received" },
  { value: "CANCELLED", label: "Cancelled" },
];

interface DraftLine {
  itemId: string;
  quantity: number;
  unitCost: number;
}

export default function ProcurementPage() {
  const identity = useIdentity();
  const queryClient = useQueryClient();
  const canView = canUse(identity, "procurement.view");
  const canManage = canUse(identity, "procurement.manage");
  const canReceive = canUse(identity, "procurement.receive");
  const [status, setStatus] = useState<PurchaseOrderStatus | "">("");
  const [error, setError] = useState("");

  const [supplierId, setSupplierId] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([{ itemId: "", quantity: 1, unitCost: 0 }]);

  const overviewQuery = useQuery({ queryKey: ["procurement", "overview"], queryFn: getProcurementOverview, enabled: canView, retry: false });
  const ordersQuery = useQuery({
    queryKey: ["procurement", "orders", status],
    queryFn: () => listPurchaseOrders({ status: status || undefined }),
    enabled: canView,
    retry: false,
  });
  const suppliersQuery = useQuery({ queryKey: ["inventory", "suppliers"], queryFn: listSuppliers, enabled: canManage, retry: false });
  const itemsQuery = useQuery({
    queryKey: ["inventory", "items", "for-po"],
    queryFn: () => listInventoryItems({ pageSize: 100 }),
    enabled: canManage,
    retry: false,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["procurement"] });
  const onError = (err: unknown) => {
    const message = getApiErrorMessage(err, "The action failed.");
    setError(message);
    toast.error("Action failed", { description: message });
  };

  const createOrder = useMutation({
    mutationFn: () =>
      createPurchaseOrder({
        supplierId,
        expectedDate: expectedDate ? new Date(`${expectedDate}T00:00:00.000Z`).toISOString() : undefined,
        notes: notes.trim() || undefined,
        items: lines.filter((l) => l.itemId).map((l) => ({ itemId: l.itemId, quantity: l.quantity, unitCost: l.unitCost })),
      }),
    onSuccess: async (order) => {
      await invalidate();
      setError("");
      setSupplierId("");
      setExpectedDate("");
      setNotes("");
      setLines([{ itemId: "", quantity: 1, unitCost: 0 }]);
      toast.success(`Order ${order.orderNumber} saved as draft`);
    },
    onError,
  });

  const action = useMutation({
    mutationFn: async ({ id, kind }: { id: string; kind: "order" | "receive" | "cancel" }) => {
      if (kind === "order") return markPurchaseOrderOrdered(id);
      if (kind === "receive") return receivePurchaseOrder(id);
      return cancelPurchaseOrder(id);
    },
    onSuccess: async (_order, vars) => {
      await invalidate();
      if (vars.kind === "receive") {
        await queryClient.invalidateQueries({ queryKey: ["inventory"] });
      }
      setError("");
      toast.success(vars.kind === "receive" ? "Order received into stock" : vars.kind === "order" ? "Order marked as ordered" : "Order cancelled");
    },
    onError,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Procurement" description="Purchase orders and receiving" />
        <PermissionCard permission="procurement.view" />
      </PageContainer>
    );
  }

  const overview = overviewQuery.data;
  const suppliers = suppliersQuery.data ?? [];
  const items = itemsQuery.data?.items ?? [];
  const validLines = lines.filter((l) => l.itemId && l.quantity > 0);
  const draftTotal = lines.reduce((sum, l) => sum + (l.itemId ? l.quantity * l.unitCost : 0), 0);

  const setLine = (index: number, patch: Partial<DraftLine>) => {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };

  return (
    <PageContainer>
      <PageHeader title="Procurement" description="Purchase orders and receiving" />

      {overviewQuery.isError && (
        <ErrorBlock error={overviewQuery.error} onRetry={() => overviewQuery.refetch()} fallback="Could not load procurement counters." />
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Draft orders" value={overview ? overview.draftOrders : "…"} hint={overview ? `${overview.totalOrders} orders total` : undefined} icon={<ClipboardList className="h-4 w-4" />} tone="bg-gray-100 text-gray-700" />
        <StatCard label="Ordered" value={overview ? overview.orderedOrders : "…"} hint={overview ? `Open value PKR ${overview.openValue}` : undefined} icon={<Truck className="h-4 w-4" />} tone="bg-blue-50 text-blue-600" />
        <StatCard label="Received" value={overview ? overview.receivedOrders : "…"} hint="Stock added to inventory" icon={<PackageCheck className="h-4 w-4" />} tone="bg-emerald-50 text-emerald-600" />
        <StatCard label="Cancelled" value={overview ? overview.cancelledOrders : "…"} icon={<XCircle className="h-4 w-4" />} tone="bg-red-50 text-red-600" />
      </div>

      <div className="mb-5 inline-flex flex-wrap gap-1 rounded-xl border bg-card p-1 shadow-card">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            onClick={() => setStatus(filter.value)}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${status === filter.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
          >
            {filter.label}
          </button>
        ))}
      </div>
      {error && <p className="mb-4 rounded-lg border border-destructive/25 bg-destructive/[0.04] px-3.5 py-2.5 text-sm text-destructive" role="alert">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-4"><CardTitle className="text-base">Purchase orders</CardTitle></CardHeader>
          <CardContent>
            {ordersQuery.isLoading ? (
              <LoadingBlock />
            ) : ordersQuery.isError ? (
              <ErrorBlock error={ordersQuery.error} onRetry={() => ordersQuery.refetch()} fallback="Could not load purchase orders." />
            ) : (ordersQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No purchase orders yet.</p>
            ) : (
              <div className="space-y-3">
                {(ordersQuery.data ?? []).map((order: ApiPurchaseOrder) => (
                  <div key={order.id} className="rounded-xl border bg-card p-4 text-sm shadow-card transition-shadow hover:shadow-card-hover">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{order.orderNumber} · {order.supplier.name}</span>
                      <StatusBadge status={order.status.toLowerCase()} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {order.items.length} line(s) · Total PKR {order.total}
                      {order.expectedDate ? ` · Expected ${formatDate(order.expectedDate)}` : ""}
                      {order.createdBy ? ` · By ${order.createdBy.fullName}` : ""}
                    </p>
                    <ul className="mt-2 space-y-1 text-xs">
                      {order.items.map((line) => (
                        <li key={line.id} className="flex justify-between gap-2">
                          <span>{line.item.name} ({line.item.code})</span>
                          <span className="text-muted-foreground">
                            {line.receivedQuantity}/{line.quantity} {line.item.unit} × PKR {line.unitCost}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {order.notes && <p className="mt-1 text-xs text-muted-foreground">{order.notes}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {canManage && order.status === "DRAFT" && (
                        <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => action.mutate({ id: order.id, kind: "order" })}>
                          <Send className="mr-1 h-3 w-3" /> Mark ordered
                        </Button>
                      )}
                      {canReceive && order.status === "ORDERED" && (
                        <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => action.mutate({ id: order.id, kind: "receive" })}>
                          <PackageCheck className="mr-1 h-3 w-3" /> Receive into stock
                        </Button>
                      )}
                      {canManage && (order.status === "DRAFT" || order.status === "ORDERED") && (
                        <Button size="sm" variant="ghost" className="text-destructive" disabled={action.isPending} onClick={() => action.mutate({ id: order.id, kind: "cancel" })}>
                          <XCircle className="mr-1 h-3 w-3" /> Cancel
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-4"><CardTitle className="text-base">New purchase order</CardTitle></CardHeader>
          <CardContent>
            {!canManage ? (
              <p className="text-sm text-muted-foreground">You need `procurement.manage` to create purchase orders.</p>
            ) : (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  createOrder.mutate();
                }}
              >
                <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="">Select supplier *</option>
                  {suppliers.filter((s) => s.isActive).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                {suppliers.length === 0 && <p className="text-xs text-muted-foreground">No suppliers yet. Add one under Inventory.</p>}

                <div className="grid grid-cols-2 gap-2">
                  <input type="date" aria-label="Expected delivery date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  <input placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                </div>

                <div className="space-y-2">
                  {lines.map((line, index) => (
                    <div key={index} className="grid grid-cols-12 items-center gap-1">
                      <select
                        aria-label="Inventory item"
                        value={line.itemId}
                        onChange={(e) => {
                          const item = items.find((i) => i.id === e.target.value);
                          setLine(index, { itemId: e.target.value, unitCost: item ? Number(item.unitPrice) : line.unitCost });
                        }}
                        className="col-span-6 flex h-10 w-full rounded-lg border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                      >
                        <option value="">Select item *</option>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>{item.name} ({item.code})</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        aria-label="Quantity"
                        value={line.quantity}
                        onChange={(e) => setLine(index, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                        className="col-span-2 flex h-10 w-full rounded-lg border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        aria-label="Unit cost"
                        value={line.unitCost}
                        onChange={(e) => setLine(index, { unitCost: Math.max(0, Number(e.target.value) || 0) })}
                        className="col-span-3 flex h-10 w-full rounded-lg border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                      />
                      <Button type="button" size="icon" variant="ghost" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((_, i) => i !== index))}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                  <Button type="button" size="sm" variant="outline" onClick={() => setLines((current) => [...current, { itemId: "", quantity: 1, unitCost: 0 }])}>
                    <Plus className="mr-1 h-3 w-3" /> Add line
                  </Button>
                </div>

                <p className="text-sm text-muted-foreground">Estimated total: PKR {draftTotal.toFixed(2)}</p>
                <Button type="submit" size="sm" disabled={!supplierId || validLines.length === 0 || createOrder.isPending}>
                  {createOrder.isPending ? "Saving…" : "Save draft order"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
