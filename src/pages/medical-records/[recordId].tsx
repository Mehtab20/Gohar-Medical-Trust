import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDate, formatDateTime } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api/http";
import { ArrowLeft, FileText } from "lucide-react";
import { getMedicalRecord, updateMedicalRecord } from "@/lib/api/medical-records";

export default function MedicalRecordDetailPage() {
  const { recordId } = useParams<{ recordId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canView = canUse(identity, "medical_records.view");
  const canUpdate = canUse(identity, "medical_records.update");
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [treatmentPlan, setTreatmentPlan] = useState("");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: ["medical-records", "detail", recordId],
    queryFn: () => getMedicalRecord(recordId as string),
    enabled: canView && Boolean(recordId),
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: () => updateMedicalRecord(recordId as string, { notes, diagnosis, treatmentPlan }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["medical-records"] });
      setEditing(false);
      setError("");
      toast.success("Record updated");
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not update the record.");
      setError(message);
      toast.error("Update failed", { description: message });
    },
  });

  if (!canView) {
    return (
      <PageContainer>
        <PermissionCard permission="medical_records.view" />
      </PageContainer>
    );
  }
  if (query.isLoading) return <PageContainer><LoadingBlock /></PageContainer>;
  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Medical record not found." />
        <Button className="mt-3" variant="outline" onClick={() => navigate("/medical-records")}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back
        </Button>
      </PageContainer>
    );
  }
  const record = query.data;

  return (
    <PageContainer>
      <button
        onClick={() => navigate("/medical-records")}
        className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Medical Records
      </button>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            <FileText className="h-5 w-5 text-primary" /> {record.recordTypeLabel}
            {record.isConfidential && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Confidential</span>
            )}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {record.patientName} · {record.patient.medicalRecordNumber} · {record.doctor.fullName} ·{" "}
            {formatDateTime(record.createdAt)}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {!editing ? (
            <>
              {record.diagnosis && (
                <p><span className="text-muted-foreground">Diagnosis:</span> {record.diagnosis}</p>
              )}
              {record.symptoms.length > 0 && (
                <p><span className="text-muted-foreground">Symptoms:</span> {record.symptoms.join(", ")}</p>
              )}
              <div>
                <p className="text-muted-foreground">Clinical notes</p>
                <p className="mt-1 whitespace-pre-wrap">{record.notes}</p>
              </div>
              {record.treatmentPlan && (
                <div>
                  <p className="text-muted-foreground">Treatment plan</p>
                  <p className="mt-1 whitespace-pre-wrap">{record.treatmentPlan}</p>
                </div>
              )}
              {record.followUpDate && (
                <p><span className="text-muted-foreground">Follow-up:</span> {formatDate(record.followUpDate)}</p>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                {canUpdate && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setNotes(record.notes);
                      setDiagnosis(record.diagnosis ?? "");
                      setTreatmentPlan(record.treatmentPlan ?? "");
                      setEditing(true);
                    }}
                  >
                    Edit record
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => navigate(`/patients/${record.patientId}`)}>
                  Open patient chart
                </Button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="edit-diagnosis" className="text-xs font-medium">Diagnosis</label>
                <input
                  id="edit-diagnosis"
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-notes" className="text-xs font-medium">Clinical notes</label>
                <textarea
                  id="edit-notes"
                  rows={5}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-plan" className="text-xs font-medium">Treatment plan</label>
                <textarea
                  id="edit-plan"
                  rows={3}
                  value={treatmentPlan}
                  onChange={(e) => setTreatmentPlan(e.target.value)}
                  className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                />
              </div>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              <div className="flex gap-2">
                <Button size="sm" disabled={mutation.isPending || notes.trim().length < 2} onClick={() => mutation.mutate()}>
                  {mutation.isPending ? "Saving…" : "Save changes"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
