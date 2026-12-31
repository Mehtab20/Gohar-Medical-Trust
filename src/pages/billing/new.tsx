import { useDeferredValue, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchInput } from "@/components/data/search-input";
import { PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { getApiErrorMessage } from "@/lib/api/http";
import { listPatients } from "@/lib/api/patients";
import { createInvoice } from "@/lib/api/billing";

interface LineItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

const emptyLine = (): LineItem => ({ description: "", quantity: 1, unitPrice: 0 });

export default function NewInvoicePage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canCreate = canUse(identity, "billing.create");
  const canViewPatients = canUse(identity, "patients.view");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [patientId, setPatientId] = useState("");
  const [items, setItems] = useState<LineItem[]>([emptyLine()]);
  const [discount, setDiscount] = useState(0);
  const [tax, setTax] = useState(0);
  const [dueDate, setDueDate] = useState("");
  const [insuranceProvider, setInsuranceProvider] = useState("");
  const [insuranceClaimNumber, setInsuranceClaimNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const patientsQuery = useQuery({
    queryKey: ["patients", "search", deferred.trim()],
    queryFn: () => listPatients({ search: deferred.trim() || undefined, page: 1, pageSize: 10 }),
    enabled: canCreate && canViewPatients,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: createInvoice,
    onSuccess: (invoice) => {
      toast.success("Invoice created");
      navigate(`/billing/${invoice.id}`);
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not create the invoice.");
      setError(message);
      toast.error("Save failed", { description: message });
    },
  });

  if (!canCreate) {
    return (
      <PageContainer>
        <PageHeader title="New Invoice" description="Create a patient invoice" />
        <PermissionCard permission="billing.create" />
      </PageContainer>
    );
  }
  const patients = patientsQuery.data?.items ?? [];
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const total = Math.max(0, subtotal - discount + tax);
  const validItems = items.filter((item) => item.description.trim() && item.quantity > 0 && item.unitPrice >= 0);

  return (
    <PageContainer>
      <PageHeader title="New Invoice" description="Create a patient invoice" />
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          if (!patientId) {
            setError("Choose a patient first.");
            return;
          }
          if (validItems.length === 0) {
            setError("Add at least one invoice line with a description.");
            return;
          }
          if (total <= 0) {
            setError("The invoice total must be more than zero.");
            return;
          }
          mutation.mutate({
            patientId,
            items: validItems.map((item) => ({ description: item.description.trim(), quantity: item.quantity, unitPrice: item.unitPrice })),
            discount: discount || undefined,
            tax: tax || undefined,
            dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`).toISOString() : undefined,
            notes: notes.trim() || undefined,
            insuranceProvider: insuranceProvider.trim() || undefined,
            insuranceClaimNumber: insuranceClaimNumber.trim() || undefined,
          });
        }}
      >
        <Card>
          <CardHeader><CardTitle className="text-base">Patient *</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <SearchInput value={search} onChange={setSearch} placeholder="Search patient by name, MRN or phone..." />
            {patients.length > 0 && (
              <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                {patients.map((patient) => (
                  <button key={patient.id} type="button" onClick={() => setPatientId(patient.id)} className={`rounded-lg border p-2 text-left text-sm ${patientId === patient.id ? "border-primary bg-primary/5" : "hover:bg-muted"}`}>
                    <span className="font-medium">{patient.firstName} {patient.lastName}</span>
                    <span className="block text-xs text-muted-foreground">{patient.medicalRecordNumber} · {patient.phone}</span>
                  </button>
                ))}
              </div>
            )}
            {!canViewPatients && <p className="text-xs text-muted-foreground">You need `patients.view` to search patients.</p>}
            {patientId && <p className="text-xs text-muted-foreground">Selected patient ID: {patientId}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Invoice items *</CardTitle>
            <Button type="button" size="sm" variant="outline" onClick={() => setItems((prev) => [...prev, emptyLine()])}>Add line</Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {items.map((item, index) => (
              <div key={index} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor={`desc-${index}`}>Description *</Label>
                  <Input id={`desc-${index}`} value={item.description} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, description: e.target.value } : row))} placeholder="e.g. Consultation fee" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`qty-${index}`}>Quantity</Label>
                  <Input id={`qty-${index}`} type="number" min={1} value={item.quantity} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, quantity: Math.max(1, Number(e.target.value) || 1) } : row))} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`price-${index}`}>Unit price (PKR)</Label>
                  <Input id={`price-${index}`} type="number" min={0} step="0.01" value={item.unitPrice} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, unitPrice: Math.max(0, Number(e.target.value) || 0) } : row))} />
                </div>
                {items.length > 1 && (
                  <div className="sm:col-span-4">
                    <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}>Remove line</Button>
                  </div>
                )}
              </div>
            ))}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="discount">Discount (PKR)</Label>
                <Input id="discount" type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tax">Tax (PKR)</Label>
                <Input id="tax" type="number" min={0} step="0.01" value={tax} onChange={(e) => setTax(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="due-date">Due date</Label>
                <Input id="due-date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="insurer">Insurance provider</Label>
                <Input id="insurer" value={insuranceProvider} onChange={(e) => setInsuranceProvider(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="claim">Claim number</Label>
                <Input id="claim" value={insuranceClaimNumber} onChange={(e) => setInsuranceClaimNumber(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="notes">Notes</Label>
              <textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
            </div>
            <div className="rounded-lg bg-muted/40 p-3 text-right text-sm">
              <p>Subtotal: PKR {subtotal.toFixed(2)}</p>
              <p className="font-semibold">Total: PKR {total.toFixed(2)}</p>
            </div>
          </CardContent>
        </Card>

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate("/billing")}>Cancel</Button>
          <Button type="submit" disabled={!patientId || total <= 0 || mutation.isPending}>{mutation.isPending ? "Saving…" : "Create Invoice"}</Button>
        </div>
      </form>
    </PageContainer>
  );
}
