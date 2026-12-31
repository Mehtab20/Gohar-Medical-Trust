import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/data/status-badge";
import { ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api/http";
import { ArrowLeft, Package } from "lucide-react";
import { getInventoryItem, recordStockMovement } from "@/lib/api/inventory";

export default function InventoryItemPage() {
  const { itemId } = useParams<{ itemId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canView = canUse(identity, "inventory.view");
  const canMove = canUse(identity, "inventory.move_stock");

  const [type, setType] = useState<"IN" | "OUT" | "ADJUST">("IN");
  const [quantity, setQuantity] = useState(0);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: ["inventory", "item", itemId],
    queryFn: () => getInventoryItem(itemId as string),
    enabled: canView && Boolean(itemId),
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: () => recordStockMovement(itemId as string, { type, quantity, reason: reason.trim() || undefined }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["inventory", "item", itemId] }),
        queryClient.invalidateQueries({ queryKey: ["inventory", "items"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory", "overview"] }),
      ]);
      setQuantity(0);
      setReason("");
      setError("");
      toast.success("Stock updated");
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not update stock.");
      setError(message);
      toast.error("Stock update failed", { description: message });
    },
  });

  if (!canView) return <PageContainer><PermissionCard permission="inventory.view" /></PageContainer>;
  if (query.isLoading) return <PageContainer><LoadingBlock /></PageContainer>;
  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Inventory item not found." />
        <Button className="mt-3" variant="outline" onClick={() => navigate("/inventory")}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      </PageContainer>
    );
  }
  const item = query.data;

  return (
    <PageContainer>
      <button onClick={() => navigate("/inventory")} className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to Inventory
      </button>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
              <Package className="h-5 w-5 text-primary" /> {item.name}
              <StatusBadge status={item.statusKey} />
            </CardTitle>
            <p className="text-sm text-muted-foreground">{item.code} · {item.category.replace(/_/g, " ")}</p>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-muted-foreground">On hand:</span> {item.quantityOnHand} {item.unit}</p>
            <p><span className="text-muted-foreground">Reorder level:</span> {item.reorderLevel}</p>
            <p><span className="text-muted-foreground">Unit price:</span> PKR {item.unitPrice}</p>
            <p><span className="text-muted-foreground">Supplier:</span> {item.supplier?.name ?? "—"}</p>
            <p><span className="text-muted-foreground">Location:</span> {item.location ?? "—"}</p>
            <p><span className="text-muted-foreground">Expiry:</span> {item.expiryDate ? formatDateTime(item.expiryDate) : "—"}</p>
            {item.notes && <p><span className="text-muted-foreground">Notes:</span> {item.notes}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Stock movement</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {!canMove ? (
              <p className="text-sm text-muted-foreground">You need `inventory.move_stock` to change stock.</p>
            ) : (
              <>
                <div className="space-y-1">
                  <label htmlFor="move-type" className="text-xs font-medium">Movement type</label>
                  <select id="move-type" value={type} onChange={(e) => setType(e.target.value as "IN" | "OUT" | "ADJUST")} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                    <option value="IN">Stock in (receive)</option>
                    <option value="OUT">Stock out (issue)</option>
                    <option value="ADJUST">Stock count (set exact quantity)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="move-qty" className="text-xs font-medium">{type === "ADJUST" ? "Counted quantity" : "Quantity"}</label>
                  <input id="move-qty" type="number" min={0} value={quantity} onChange={(e) => setQuantity(Math.max(0, Number(e.target.value) || 0))} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                </div>
                <div className="space-y-1">
                  <label htmlFor="move-reason" className="text-xs font-medium">Reason</label>
                  <input id="move-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Purchase receipt, ward issue" className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                </div>
                {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
                <Button size="sm" disabled={mutation.isPending || quantity <= 0} onClick={() => mutation.mutate()}>
                  {mutation.isPending ? "Saving…" : "Record movement"}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader><CardTitle className="text-base">Stock ledger</CardTitle></CardHeader>
        <CardContent>
          {item.transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No stock movements recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {item.transactions.map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-xs">
                  <span className="font-medium">
                    {entry.type} {entry.quantity > 0 || entry.type === "IN" ? `+${entry.quantity}` : entry.quantity} → balance {entry.balanceAfter}
                  </span>
                  <span className="text-muted-foreground">
                    {formatDateTime(entry.createdAt)} · {entry.performedBy.fullName}{entry.reason ? ` · ${entry.reason}` : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
