import { useDeferredValue, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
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
import {
  RECORD_TYPE_LABELS,
  createMedicalRecord,
  type ApiMedicalRecordType,
} from "@/lib/api/medical-records";

export default function NewMedicalRecordPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const identity = useIdentity();
  const canCreate = canUse(identity, "medical_records.create");
  const canViewPatients = canUse(identity, "patients.view");

  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [patientId, setPatientId] = useState(params.get("patientId") ?? "");
  const [recordType, setRecordType] = useState<ApiMedicalRecordType>("CONSULTATION");
  const [diagnosis, setDiagnosis] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [notes, setNotes] = useState("");
  const [treatmentPlan, setTreatmentPlan] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [isConfidential, setIsConfidential] = useState(false);
  const [error, setError] = useState("");

  const patientsQuery = useQuery({
    queryKey: ["patients", "search", deferred.trim()],
    queryFn: () => listPatients({ search: deferred.trim() || undefined, page: 1, pageSize: 10 }),
    enabled: canCreate && canViewPatients,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: createMedicalRecord,
    onSuccess: (record) => {
      toast.success("Medical record created");
      navigate(`/medical-records/${record.id}`);
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not save the record.");
      setError(message);
      toast.error("Save failed", { description: message });
    },
  });

  if (!canCreate) {
    return (
      <PageContainer>
        <PageHeader title="New Medical Record" description="Write a clinical note" />
        <PermissionCard permission="medical_records.create" />
      </PageContainer>
    );
  }

  const patients = patientsQuery.data?.items ?? [];

  return (
    <PageContainer>
      <PageHeader title="New Medical Record" description="Write a clinical note" />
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
            recordType,
            diagnosis: diagnosis.trim() || undefined,
            symptoms: symptoms
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean),
            notes: notes.trim(),
            treatmentPlan: treatmentPlan.trim() || undefined,
            followUpDate: followUpDate ? new Date(`${followUpDate}T00:00:00.000Z`).toISOString() : undefined,
            isConfidential,
          });
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Patient *</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <SearchInput value={search} onChange={setSearch} placeholder="Search patient by name, MRN or phone..." />
            {patients.length > 0 && (
              <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                {patients.map((patient) => (
                  <button
                    key={patient.id}
                    type="button"
                    onClick={() => setPatientId(patient.id)}
                    className={`rounded-lg border p-2 text-left text-sm ${
                      patientId === patient.id ? "border-primary bg-primary/5" : "hover:bg-muted"
                    }`}
                  >
                    <span className="font-medium">
                      {patient.firstName} {patient.lastName}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {patient.medicalRecordNumber} · {patient.phone}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {!canViewPatients && (
              <p className="text-xs text-muted-foreground">You need `patients.view` to search patients.</p>
            )}
            {patientId && <p className="text-xs text-muted-foreground">Selected patient ID: {patientId}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Clinical details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="record-type">Record type</Label>
              <select
                id="record-type"
                value={recordType}
                onChange={(event) => setRecordType(event.target.value as ApiMedicalRecordType)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
              >
                {(Object.keys(RECORD_TYPE_LABELS) as ApiMedicalRecordType[]).map((key) => (
                  <option key={key} value={key}>
                    {RECORD_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="diagnosis">Diagnosis</Label>
              <Input id="diagnosis" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} maxLength={500} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="symptoms">Symptoms (comma separated)</Label>
              <Input id="symptoms" value={symptoms} onChange={(e) => setSymptoms(e.target.value)} placeholder="Fever, cough" />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="notes">Clinical notes *</Label>
              <textarea
                id="notes"
                required
                minLength={2}
                row={5}
                rows={5}
                maxLength={8000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="plan">Treatment plan</Label>
              <textarea
                id="plan"
                rows={3}
                value={treatmentPlan}
                onChange={(e) => setTreatmentPlan(e.target.value)}
                maxLength={4000}
                className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="follow-up">Follow-up date</Label>
              <Input id="follow-up" type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 self-end text-sm">
              <input
                type="checkbox"
                checked={isConfidential}
                onChange={(e) => setIsConfidential(e.target.checked)}
              />
              Mark as confidential
            </label>
          </CardContent>
        </Card>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate("/medical-records")}>
            Cancel
          </Button>
          <Button type="submit" disabled={!patientId || notes.trim().length < 2 || mutation.isPending}>
            {mutation.isPending ? "Saving…" : "Save Record"}
          </Button>
        </div>
      </form>
    </PageContainer>
  );
}
