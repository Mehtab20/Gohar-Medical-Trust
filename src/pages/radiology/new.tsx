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
import { createRadiologyOrder } from "@/lib/api/radiology";

export default function NewRadiologyOrderPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canCreate = canUse(identity, "radiology.create");
  const canViewPatients = canUse(identity, "patients.view");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [patientId, setPatientId] = useState("");
  const [studyName, setStudyName] = useState("");
  const [modality, setModality] = useState("");
  const [bodyPart, setBodyPart] = useState("");
  const [priority, setPriority] = useState<"ROUTINE" | "URGENT" | "EMERGENCY">("ROUTINE");
  const [clinicalNotes, setClinicalNotes] = useState("");
  const [error, setError] = useState("");

  const patientsQuery = useQuery({
    queryKey: ["patients", "search", deferred.trim()],
    queryFn: () => listPatients({ search: deferred.trim() || undefined, page: 1, pageSize: 10 }),
    enabled: canCreate && canViewPatients,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: createRadiologyOrder,
    onSuccess: (created) => {
      toast.success("Imaging order created");
      navigate(`/radiology/${created.id}`);
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not create the imaging order.");
      setError(message);
      toast.error("Order failed", { description: message });
    },
  });

  if (!canCreate) {
    return (
      <PageContainer>
        <PageHeader title="New Imaging Order" description="Order an imaging study" />
        <PermissionCard permission="radiology.create" />
      </PageContainer>
    );
  }
  const patients = patientsQuery.data?.items ?? [];

  return (
    <PageContainer>
      <PageHeader title="New Imaging Order" description="Order an imaging study" />
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          if (!patientId) {
            setError("Choose a patient first.");
            return;
          }
          mutation.mutate({
            patientId,
            studyName: studyName.trim(),
            modality: modality.trim() || undefined,
            bodyPart: bodyPart.trim() || undefined,
            priority,
            clinicalNotes: clinicalNotes.trim() || undefined,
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
          <CardHeader><CardTitle className="text-base">Study details</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="study">Study name *</Label>
              <Input id="study" required minLength={2} value={studyName} onChange={(e) => setStudyName(e.target.value)} placeholder="e.g. Chest X-Ray" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="modality">Modality</Label>
              <Input id="modality" value={modality} onChange={(e) => setModality(e.target.value)} placeholder="e.g. X-Ray, CT, MRI, Ultrasound" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="body-part">Body part</Label>
              <Input id="body-part" value={bodyPart} onChange={(e) => setBodyPart(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="priority">Priority</Label>
              <select id="priority" value={priority} onChange={(e) => setPriority(e.target.value as "ROUTINE" | "URGENT" | "EMERGENCY")} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                <option value="ROUTINE">Routine</option>
                <option value="URGENT">Urgent</option>
                <option value="EMERGENCY">Emergency</option>
              </select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="notes">Clinical notes</Label>
              <textarea id="notes" rows={3} value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
            </div>
          </CardContent>
        </Card>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate("/radiology")}>Cancel</Button>
          <Button type="submit" disabled={!patientId || studyName.trim().length < 2 || mutation.isPending}>
            {mutation.isPending ? "Ordering…" : "Create Imaging Order"}
          </Button>
        </div>
      </form>
    </PageContainer>
  );
}
