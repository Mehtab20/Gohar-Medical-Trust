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
import { createPrescription, type PrescriptionItemInput } from "@/lib/api/pharmacy";

const emptyItem = (): PrescriptionItemInput => ({
  medicationName: "",
  dosage: "",
  frequency: "",
  duration: "",
  quantity: 1,
  instructions: "",
});

export default function NewPrescriptionPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canPrescribe = canUse(identity, "pharmacy.prescribe");
  const canViewPatients = canUse(identity, "patients.view");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [patientId, setPatientId] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<PrescriptionItemInput[]>([emptyItem()]);
  const [error, setError] = useState("");

  const patientsQuery = useQuery({
    queryKey: ["patients", "search", deferred.trim()],
    queryFn: () => listPatients({ search: deferred.trim() || undefined, page: 1, pageSize: 10 }),
    enabled: canPrescribe && canViewPatients,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: createPrescription,
    onSuccess: (rx) => {
      toast.success("Prescription created");
      navigate(`/pharmacy/${rx.id}`);
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not save the prescription.");
      setError(message);
      toast.error("Save failed", { description: message });
    },
  });

  if (!canPrescribe) {
    return (
      <PageContainer>
        <PageHeader title="New Prescription" description="Write a prescription" />
        <PermissionCard permission="pharmacy.prescribe" />
      </PageContainer>
    );
  }
  const patients = patientsQuery.data?.items ?? [];
  const validItems = items.filter(
    (item) => item.medicationName.trim() && item.dosage.trim() && item.frequency.trim() && item.quantity > 0,
  );

  return (
    <PageContainer>
      <PageHeader title="New Prescription" description="Write a prescription" />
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
            setError("Add at least one complete medicine item.");
            return;
          }
          mutation.mutate({
            patientId,
            notes: notes.trim() || undefined,
            items: validItems.map((item) => ({
              ...item,
              duration: item.duration?.trim() || undefined,
              instructions: item.instructions?.trim() || undefined,
            })),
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
            <CardTitle className="text-base">Medicines *</CardTitle>
            <Button type="button" size="sm" variant="outline" onClick={() => setItems((prev) => [...prev, emptyItem()])}>Add medicine</Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {items.map((item, index) => (
              <div key={index} className="space-y-2 rounded-lg border p-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor={`med-${index}`}>Medicine *</Label>
                    <Input id={`med-${index}`} value={item.medicationName} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, medicationName: e.target.value } : row))} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`dosage-${index}`}>Dosage *</Label>
                    <Input id={`dosage-${index}`} value={item.dosage} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, dosage: e.target.value } : row))} placeholder="e.g. 500 mg" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`freq-${index}`}>Frequency *</Label>
                    <Input id={`freq-${index}`} value={item.frequency} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, frequency: e.target.value } : row))} placeholder="e.g. Twice daily" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`duration-${index}`}>Duration</Label>
                    <Input id={`duration-${index}`} value={item.duration ?? ""} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, duration: e.target.value } : row))} placeholder="e.g. 7 days" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`qty-${index}`}>Quantity *</Label>
                    <Input id={`qty-${index}`} type="number" min={1} value={item.quantity} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, quantity: Number(e.target.value) } : row))} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`instr-${index}`}>Instructions</Label>
                    <Input id={`instr-${index}`} value={item.instructions ?? ""} onChange={(e) => setItems((prev) => prev.map((row, i) => i === index ? { ...row, instructions: e.target.value } : row))} />
                  </div>
                </div>
                {items.length > 1 && (
                  <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}>Remove</Button>
                )}
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="rx-notes">Notes</Label>
              <textarea id="rx-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
            </div>
          </CardContent>
        </Card>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate("/pharmacy")}>Cancel</Button>
          <Button type="submit" disabled={!patientId || mutation.isPending}>{mutation.isPending ? "Saving…" : "Create Prescription"}</Button>
        </div>
      </form>
    </PageContainer>
  );
}
