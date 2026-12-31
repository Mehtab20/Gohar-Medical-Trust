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
import { ArrowLeft, Scan } from "lucide-react";
import {
  cancelRadiologyOrder,
  getRadiologyOrder,
  performRadiologyOrder,
  reportRadiologyOrder,
  scheduleRadiologyOrder,
} from "@/lib/api/radiology";

export default function RadiologyOrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canView = canUse(identity, "radiology.view");
  const canPerform = canUse(identity, "radiology.perform");
  const canReport = canUse(identity, "radiology.report");
  const canCreate = canUse(identity, "radiology.create");

  const [scheduledAt, setScheduledAt] = useState("");
  const [findings, setFindings] = useState("");
  const [impression, setImpression] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: ["radiology", "detail", orderId],
    queryFn: () => getRadiologyOrder(orderId as string),
    enabled: canView && Boolean(orderId),
    retry: false,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["radiology"] });
  const onError = (err: unknown) => {
    const message = getApiErrorMessage(err, "The action failed.");
    setError(message);
    toast.error("Action failed", { description: message });
  };
  const schedule = useMutation({
    mutationFn: () => scheduleRadiologyOrder(orderId as string, new Date(scheduledAt).toISOString()),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Study scheduled"); },
    onError,
  });
  const perform = useMutation({
    mutationFn: () => performRadiologyOrder(orderId as string),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Study marked performed"); },
    onError,
  });
  const report = useMutation({
    mutationFn: () => reportRadiologyOrder(orderId as string, { findings, impression: impression.trim() || undefined }),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Report saved"); },
    onError,
  });
  const cancel = useMutation({
    mutationFn: () => cancelRadiologyOrder(orderId as string, cancelReason.trim() || undefined),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Order cancelled"); },
    onError,
  });

  if (!canView) return <PageContainer><PermissionCard permission="radiology.view" /></PageContainer>;
  if (query.isLoading) return <PageContainer><LoadingBlock /></PageContainer>;
  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Imaging order not found." />
        <Button className="mt-3" variant="outline" onClick={() => navigate("/radiology")}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      </PageContainer>
    );
  }

  const order = query.data;
  const closed = order.status === "COMPLETED" || order.status === "CANCELLED";
  const busy = schedule.isPending || perform.isPending || report.isPending || cancel.isPending;

  return (
    <PageContainer>
      <button onClick={() => navigate("/radiology")} className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to Radiology
      </button>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            <Scan className="h-5 w-5 text-primary" /> {order.studyName}
            <StatusBadge status={order.statusKey} />
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {order.orderNumber} · {order.patientName} ({order.patient.medicalRecordNumber}) · ordered by {order.orderedBy.fullName}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <p><span className="text-muted-foreground">Modality:</span> {order.modality ?? "—"}</p>
            <p><span className="text-muted-foreground">Body part:</span> {order.bodyPart ?? "—"}</p>
            <p><span className="text-muted-foreground">Priority:</span> {order.priority}</p>
            <p><span className="text-muted-foreground">Scheduled:</span> {order.scheduledAt ? formatDateTime(order.scheduledAt) : "—"}</p>
            <p><span className="text-muted-foreground">Performed:</span> {order.performedAt ? formatDateTime(order.performedAt) : "—"}</p>
            <p><span className="text-muted-foreground">Reported by:</span> {order.reportedBy?.fullName ?? "—"}</p>
          </div>
          {order.clinicalNotes && <p><span className="text-muted-foreground">Clinical notes:</span> {order.clinicalNotes}</p>}
          {order.findings && (
            <div className="rounded-lg border bg-muted/20 p-3">
              <p className="text-xs font-medium text-muted-foreground">Findings</p>
              <p className="mt-1 whitespace-pre-wrap">{order.findings}</p>
              {order.impression && <p className="mt-2 text-xs"><span className="text-muted-foreground">Impression:</span> {order.impression}</p>}
            </div>
          )}
          {order.cancelledReason && <p className="text-muted-foreground">Cancelled: {order.cancelledReason}</p>}

          {!closed && (
            <div className="flex flex-wrap gap-2">
              {canPerform && (order.status === "ORDERED" || order.status === "SCHEDULED") && (
                <Button size="sm" disabled={busy} onClick={() => perform.mutate()}>Mark performed</Button>
              )}
              {canCreate && (
                <div className="flex w-full flex-wrap items-end gap-2 border-t pt-3">
                  <div className="min-w-[200px] flex-1 space-y-1">
                    <label htmlFor="cancel-reason" className="text-xs font-medium">Cancel reason</label>
                    <input id="cancel-reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                  </div>
                  <Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={() => cancel.mutate()}>Cancel order</Button>
                </div>
              )}
            </div>
          )}

          {!closed && canPerform && order.status === "ORDERED" && (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
              <div className="min-w-[200px] flex-1 space-y-1">
                <label htmlFor="schedule-at" className="text-xs font-medium">Schedule date and time</label>
                <input id="schedule-at" type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <Button size="sm" variant="outline" disabled={busy || !scheduledAt} onClick={() => schedule.mutate()}>Schedule study</Button>
            </div>
          )}

          {!closed && canReport && (
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-medium">Radiology report</p>
              <textarea aria-label="Findings" rows={4} placeholder="Findings *" value={findings} onChange={(e) => setFindings(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              <textarea aria-label="Impression" rows={2} placeholder="Impression" value={impression} onChange={(e) => setImpression(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              <Button size="sm" disabled={busy || findings.trim().length < 2} onClick={() => report.mutate()}>Save report &amp; complete</Button>
            </div>
          )}

          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button size="sm" variant="outline" onClick={() => navigate(`/patients/${order.patientId}`)}>Open patient chart</Button>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
