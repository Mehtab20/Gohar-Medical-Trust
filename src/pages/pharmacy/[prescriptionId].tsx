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
import { ArrowLeft, Pill } from "lucide-react";
import { cancelPrescription, dispensePrescription, getPrescription } from "@/lib/api/pharmacy";

export default function PrescriptionDetailPage() {
  const { prescriptionId } = useParams<{ prescriptionId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canView = canUse(identity, "pharmacy.view");
  const canDispense = canUse(identity, "pharmacy.dispense");
  const canPrescribe = canUse(identity, "pharmacy.prescribe");
  const [cancelReason, setCancelReason] = useState("");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: ["pharmacy", "detail", prescriptionId],
    queryFn: () => getPrescription(prescriptionId as string),
    enabled: canView && Boolean(prescriptionId),
    retry: false,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["pharmacy"] });
  const onError = (err: unknown) => {
    const message = getApiErrorMessage(err, "The action failed.");
    setError(message);
    toast.error("Action failed", { description: message });
  };
  const dispense = useMutation({
    mutationFn: () => dispensePrescription(prescriptionId as string),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Prescription dispensed"); },
    onError,
  });
  const cancel = useMutation({
    mutationFn: () => cancelPrescription(prescriptionId as string, cancelReason.trim() || undefined),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Prescription cancelled"); },
    onError,
  });

  if (!canView) return <PageContainer><PermissionCard permission="pharmacy.view" /></PageContainer>;
  if (query.isLoading) return <PageContainer><LoadingBlock /></PageContainer>;
  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Prescription not found." />
        <Button className="mt-3" variant="outline" onClick={() => navigate("/pharmacy")}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      </PageContainer>
    );
  }
  const rx = query.data;
  const busy = dispense.isPending || cancel.isPending;

  return (
    <PageContainer>
      <button onClick={() => navigate("/pharmacy")} className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to Pharmacy
      </button>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            <Pill className="h-5 w-5 text-primary" /> {rx.prescriptionNumber}
            <StatusBadge status={rx.statusKey} />
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {rx.patientName} ({rx.patient.medicalRecordNumber}) · prescribed by {rx.prescribedBy.fullName} · {formatDateTime(rx.createdAt)}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Medicine</th>
                  <th className="py-2 pr-3">Dosage</th>
                  <th className="py-2 pr-3">Frequency</th>
                  <th className="py-2 pr-3">Duration</th>
                  <th className="py-2 pr-3">Qty</th>
                  <th className="py-2">Instructions</th>
                </tr>
              </thead>
              <tbody>
                {rx.items.map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">{item.medicationName}</td>
                    <td className="py-2 pr-3">{item.dosage}</td>
                    <td className="py-2 pr-3">{item.frequency}</td>
                    <td className="py-2 pr-3">{item.duration ?? "—"}</td>
                    <td className="py-2 pr-3">{item.quantity}</td>
                    <td className="py-2">{item.instructions ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rx.notes && <p><span className="text-muted-foreground">Notes:</span> {rx.notes}</p>}
          {rx.dispensedAt && (
            <p><span className="text-muted-foreground">Dispensed:</span> {formatDateTime(rx.dispensedAt)} by {rx.dispensedBy?.fullName ?? "—"}</p>
          )}

          {rx.status === "PENDING" && (
            <div className="flex flex-wrap items-end gap-3 border-t pt-3">
              {canDispense && <Button size="sm" disabled={busy} onClick={() => dispense.mutate()}>{dispense.isPending ? "Dispensing…" : "Mark dispensed"}</Button>}
              {canPrescribe && (
                <div className="flex items-end gap-2">
                  <div className="space-y-1">
                    <label htmlFor="cancel-reason" className="text-xs font-medium">Cancel reason</label>
                    <input id="cancel-reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  </div>
                  <Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={() => cancel.mutate()}>Cancel prescription</Button>
                </div>
              )}
            </div>
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button size="sm" variant="outline" onClick={() => navigate(`/patients/${rx.patientId}`)}>Open patient chart</Button>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
