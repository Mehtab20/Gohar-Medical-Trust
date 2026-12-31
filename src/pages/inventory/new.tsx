import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { getApiErrorMessage } from "@/lib/api/http";
import {
  createInventoryItem,
  createSupplier,
  listSuppliers,
  type ApiInventoryCategory,
} from "@/lib/api/inventory";

const CATEGORIES: ApiInventoryCategory[] = ["MEDICATION", "SURGICAL", "PPE", "EQUIPMENT", "LAB_SUPPLY", "GENERAL"];

export default function NewInventoryItemPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canManage = canUse(identity, "inventory.manage_items");
  const canManageSuppliers = canUse(identity, "inventory.manage_suppliers");

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [category, setCategory] = useState<ApiInventoryCategory>("GENERAL");
  const [unit, setUnit] = useState("unit");
  const [quantityOnHand, setQuantityOnHand] = useState(0);
  const [reorderLevel, setReorderLevel] = useState(10);
  const [unitPrice, setUnitPrice] = useState(0);
  const [supplierId, setSupplierId] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierContact, setSupplierContact] = useState("");
  const [supplierError, setSupplierError] = useState("");

  const suppliersQuery = useQuery({ queryKey: ["inventory", "suppliers"], queryFn: listSuppliers, enabled: canManage, retry: false });

  const itemMutation = useMutation({
    mutationFn: createInventoryItem,
    onSuccess: (item) => {
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      toast.success("Inventory item created");
      navigate(`/inventory/${item.id}`);
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not create the item.");
      setError(message);
      toast.error("Save failed", { description: message });
    },
  });

  const supplierMutation = useMutation({
    mutationFn: () => createSupplier({ name: supplierName.trim(), phone: supplierPhone.trim() || undefined, contactPerson: supplierContact.trim() || undefined }),
    onSuccess: async (supplier) => {
      await queryClient.invalidateQueries({ queryKey: ["inventory", "suppliers"] });
      setSupplierId(supplier.id);
      setSupplierName("");
      setSupplierPhone("");
      setSupplierContact("");
      setSupplierError("");
      toast.success("Supplier added");
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not add the supplier.");
      setSupplierError(message);
      toast.error("Supplier failed", { description: message });
    },
  });

  if (!canManage) {
    return (
      <PageContainer>
        <PageHeader title="New Inventory Item" description="Add stock to the inventory" />
        <PermissionCard permission="inventory.manage_items" />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="New Inventory Item" description="Add stock to the inventory" />
      <div className="grid gap-6 lg:grid-cols-3">
        <form
          className="space-y-4 lg:col-span-2"
          onSubmit={(event) => {
            event.preventDefault();
            setError("");
            itemMutation.mutate({
              name: name.trim(),
              code: code.trim() || undefined,
              category,
              unit: unit.trim() || "unit",
              quantityOnHand,
              reorderLevel,
              unitPrice,
              supplierId: supplierId || undefined,
              expiryDate: expiryDate ? new Date(`${expiryDate}T00:00:00.000Z`).toISOString() : undefined,
              location: location.trim() || undefined,
              notes: notes.trim() || undefined,
            });
          }}
        >
          <Card>
            <CardHeader><CardTitle className="text-base">Item details</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="name">Name *</Label>
                <Input id="name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="code">Code (optional)</Label>
                <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Auto if empty" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">Category</Label>
                <select id="category" value={category} onChange={(e) => setCategory(e.target.value as ApiInventoryCategory)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="unit">Unit</Label>
                <Input id="unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. tablet, box" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="qty">Opening stock</Label>
                <Input id="qty" type="number" min={0} value={quantityOnHand} onChange={(e) => setQuantityOnHand(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reorder">Reorder level</Label>
                <Input id="reorder" type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="price">Unit price (PKR)</Label>
                <Input id="price" type="number" min={0} step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="supplier">Supplier</Label>
                <select id="supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="">No supplier</option>
                  {(suppliersQuery.data ?? []).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="expiry">Expiry date</Label>
                <Input id="expiry" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="location">Store location</Label>
                <Input id="location" value={location} onChange={(e) => setLocation(e.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="notes">Notes</Label>
                <textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
            </CardContent>
          </Card>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => navigate("/inventory")}>Cancel</Button>
            <Button type="submit" disabled={name.trim().length < 2 || itemMutation.isPending}>{itemMutation.isPending ? "Saving…" : "Create Item"}</Button>
          </div>
        </form>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Add supplier</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {!canManageSuppliers ? (
                <p className="text-xs text-muted-foreground">You need `inventory.manage_suppliers` to add suppliers.</p>
              ) : (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="sup-name">Supplier name *</Label>
                    <Input id="sup-name" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sup-contact">Contact person</Label>
                    <Input id="sup-contact" value={supplierContact} onChange={(e) => setSupplierContact(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sup-phone">Phone</Label>
                    <Input id="sup-phone" value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} />
                  </div>
                  {supplierError && <p className="text-xs text-destructive" role="alert">{supplierError}</p>}
                  <Button type="button" size="sm" variant="outline" disabled={supplierName.trim().length < 2 || supplierMutation.isPending} onClick={() => supplierMutation.mutate()}>
                    {supplierMutation.isPending ? "Adding…" : "Add supplier"}
                  </Button>
                </>
              )}
              {suppliersQuery.isError && (
                <ErrorBlock error={suppliersQuery.error} onRetry={() => suppliersQuery.refetch()} fallback="Could not load suppliers." />
              )}
              {(suppliersQuery.data ?? []).length > 0 && (
                <div className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
                  {(suppliersQuery.data ?? []).map((supplier) => (
                    <p key={supplier.id} className="truncate">· {supplier.name}{supplier.phone ? ` — ${supplier.phone}` : ""}</p>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          {params.get("suppliers") === "1" && (
            <p className="text-xs text-muted-foreground">Select a supplier in the item form before you save the item.</p>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
