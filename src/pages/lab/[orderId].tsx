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
import { ArrowLeft, FlaskConical } from "lucide-react";
import {
  cancelLabOrder,
  collectLabSample,
  enterLabResult,
  getLabOrder,
  verifyLabResult,
} from "@/lib/api/lab";

export default function LabOrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canView = canUse(identity, "laboratory.view");
  const canCollect = canUse(identity, "laboratory.collect_sample");
  const canEnter = canUse(identity, "laboratory.enter_result");
  const canVerify = canUse(identity, "laboratory.verify_result");
  const canCreate = canUse(identity, "laboratory.create");

  const [resultValue, setResultValue] = useState("");
  const [referenceRange, setReferenceRange] = useState("");
  const [resultNotes, setResultNotes] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: ["lab", "detail", orderId],
    queryFn: () => getLabOrder(orderId as string),
    enabled: canView && Boolean(orderId),
    retry: false,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["lab"] });

  const onError = (err: unknown) => {
    const message = getApiErrorMessage(err, "The action failed.");
    setError(message);
    toast.error("Action failed", { description: message });
  };
  const collect = useMutation({
    mutationFn: () => collectLabSample(orderId as string),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Sample collected"); },
    onError,
  });
  const enter = useMutation({
    mutationFn: () => enterLabResult(orderId as string, { resultValue, referenceRange: referenceRange.trim() || undefined, resultNotes: resultNotes.trim() || undefined }),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Result saved"); },
    onError,
  });
  const verify = useMutation({
    mutationFn: () => verifyLabResult(orderId as string),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Result verified"); },
    onError,
  });
  const cancel = useMutation({
    mutationFn: () => cancelLabOrder(orderId as string, cancelReason.trim() || undefined),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Lab order cancelled"); },
    onError,
  });

  if (!canView) return <PageContainer><PermissionCard permission="laboratory.view" /></PageContainer>;
  if (query.isLoading) return <PageContainer><LoadingBlock /></PageContainer>;
  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Lab order not found." />
        <Button className="mt-3" variant="outline" onClick={() => navigate("/lab")}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      </PageContainer>
    );
  }

  const order = query.data;
  const closed = order.status === "COMPLETED" || order.status === "CANCELLED";
  const busy = collect.isPending || enter.isPending || verify.isPending || cancel.isPending;

  return (
    <PageContainer>
      <button onClick={() => navigate("/lab")} className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to Laboratory
      </button>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            <FlaskConical className="h-5 w-5 text-primary" /> {order.testName}
            <StatusBadge status={order.statusKey} />
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {order.orderNumber} · {order.patientName} ({order.patient.medicalRecordNumber}) · ordered by {order.orderedBy.fullName}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <p><span className="text-muted-foreground">Priority:</span> {order.priority}</p>
            <p><span className="text-muted-foreground">Specimen:</span> {order.specimenType ?? "—"}</p>
            <p><span className="text-muted-foreground">Created:</span> {formatDateTime(order.createdAt)}</p>
            <p><span className="text-muted-foreground">Collected:</span> {order.collectedAt ? formatDateTime(order.collectedAt) : "—"}</p>
            <p><span className="text-muted-foreground">Completed:</span> {order.completedAt ? formatDateTime(order.completedAt) : "—"}</p>
            <p><span className="text-muted-foreground">Verified by:</span> {order.verifiedBy?.fullName ?? "—"}</p>
          </div>
          {order.clinicalNotes && (
            <p><span className="text-muted-foreground">Clinical notes:</span> {order.clinicalNotes}</p>
          )}

          {order.resultValue && (
            <div className="rounded-lg border bg-muted/20 p-3">
              <p className="text-xs font-medium text-muted-foreground">Result</p>
              <p className="mt-1 font-medium">{order.resultValue}</p>
              {order.referenceRange && <p className="mt-1 text-xs text-muted-foreground">Reference: {order.referenceRange}</p>}
              {order.resultNotes && <p className="mt-1 text-xs text-muted-foreground">{order.resultNotes}</p>}
            </div>
          )}
          {order.cancelledReason && <p className="text-sm text-muted-foreground">Cancelled: {order.cancelledReason}</p>}

          {!closed && (
            <div className="flex flex-wrap gap-2">
              {order.status === "ORDERED" && canCollect && (
                <Button size="sm" disabled={busy} onClick={() => collect.mutate()}>Mark sample collected</Button>
              )}
              {(order.status === "SAMPLE_COLLECTED" || order.status === "IN_ANALYSIS") && canVerify && order.resultValue && (
                <Button size="sm" disabled={busy} onClick={() => verify.mutate()}>Verify result</Button>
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

          {!closed && (order.status === "SAMPLE_COLLECTED" || order.status === "IN_ANALYSIS") && canEnter && (
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-medium">Enter result</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <input aria-label="Result value" placeholder="Result value *" value={resultValue} onChange={(e) => setResultValue(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
                <input aria-label="Reference range" placeholder="Reference range" value={referenceRange} onChange={(e) => setReferenceRange(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <textarea aria-label="Result notes" rows={2} placeholder="Notes" value={resultNotes} onChange={(e) => setResultNotes(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              <Button size="sm" disabled={busy || resultValue.trim().length === 0} onClick={() => enter.mutate()}>Save result</Button>
            </div>
          )}

          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button size="sm" variant="outline" onClick={() => navigate(`/patients/${order.patientId}`)}>Open patient chart</Button>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
