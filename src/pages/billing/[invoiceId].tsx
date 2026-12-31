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
import { ArrowLeft, Receipt } from "lucide-react";
import {
  cancelInvoice,
  getInvoice,
  issueInvoice,
  recordPayment,
  refundInvoice,
  type ApiPaymentMethod,
} from "@/lib/api/billing";

export default function InvoiceDetailPage() {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canView = canUse(identity, "billing.view");
  const canCreate = canUse(identity, "billing.create");
  const canPay = canUse(identity, "billing.record_payment");
  const canRefund = canUse(identity, "billing.refund");

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<ApiPaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: ["billing", "detail", invoiceId],
    queryFn: () => getInvoice(invoiceId as string),
    enabled: canView && Boolean(invoiceId),
    retry: false,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["billing"] });
  const onError = (err: unknown) => {
    const message = getApiErrorMessage(err, "The action failed.");
    setError(message);
    toast.error("Action failed", { description: message });
  };
  const issue = useMutation({
    mutationFn: () => issueInvoice(invoiceId as string),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Invoice issued"); },
    onError,
  });
  const pay = useMutation({
    mutationFn: () => recordPayment(invoiceId as string, { amount: Number(amount), method, reference: reference.trim() || undefined }),
    onSuccess: async () => { await refresh(); setAmount(""); setReference(""); setError(""); toast.success("Payment recorded"); },
    onError,
  });
  const cancel = useMutation({
    mutationFn: () => cancelInvoice(invoiceId as string, reason.trim() || undefined),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Invoice cancelled"); },
    onError,
  });
  const refund = useMutation({
    mutationFn: () => refundInvoice(invoiceId as string, reason.trim() || undefined),
    onSuccess: async () => { await refresh(); setError(""); toast.success("Invoice refunded"); },
    onError,
  });

  if (!canView) return <PageContainer><PermissionCard permission="billing.view" /></PageContainer>;
  if (query.isLoading) return <PageContainer><LoadingBlock /></PageContainer>;
  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Invoice not found." />
        <Button className="mt-3" variant="outline" onClick={() => navigate("/billing")}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      </PageContainer>
    );
  }
  const invoice = query.data;
  const busy = issue.isPending || pay.isPending || cancel.isPending || refund.isPending;
  const canTakePayment = canPay && (invoice.status === "ISSUED" || invoice.status === "PARTIAL_PAID" || invoice.status === "OVERDUE") && Number(invoice.balance) > 0;
  const canIssue = canCreate && invoice.status === "DRAFT";
  const canCancel = canCreate && (invoice.status === "DRAFT" || invoice.status === "ISSUED");
  const canRefundNow = canRefund && invoice.status !== "CANCELLED" && invoice.status !== "REFUNDED";

  return (
    <PageContainer>
      <button onClick={() => navigate("/billing")} className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to Billing
      </button>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            <Receipt className="h-5 w-5 text-primary" /> {invoice.invoiceNumber}
            <StatusBadge status={invoice.statusKey} />
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {invoice.patientName} ({invoice.patient.medicalRecordNumber}) · created by {invoice.createdBy.fullName} · {formatDateTime(invoice.createdAt)}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 pr-3">Qty</th>
                  <th className="py-2 pr-3">Unit price</th>
                  <th className="py-2">Line total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="py-2 pr-3">{item.description}</td>
                    <td className="py-2 pr-3">{item.quantity}</td>
                    <td className="py-2 pr-3">PKR {item.unitPrice}</td>
                    <td className="py-2">PKR {item.lineTotal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ml-auto max-w-xs space-y-1 text-right">
            <p>Subtotal: PKR {invoice.subtotal}</p>
            <p>Discount: PKR {invoice.discount} · Tax: PKR {invoice.tax}</p>
            <p className="font-semibold">Total: PKR {invoice.totalAmount}</p>
            <p>Paid: PKR {invoice.paidAmount}</p>
            <p className="font-semibold text-red-600">Balance: PKR {invoice.balance}</p>
          </div>
          {invoice.insuranceProvider && (
            <p><span className="text-muted-foreground">Insurance:</span> {invoice.insuranceProvider} {invoice.insuranceClaimNumber ? `· Claim ${invoice.insuranceClaimNumber}` : ""}</p>
          )}
          {invoice.notes && <p className="whitespace-pre-wrap"><span className="text-muted-foreground">Notes:</span> {invoice.notes}</p>}

          <div className="flex flex-wrap gap-2 border-t pt-3">
            {canIssue && <Button size="sm" disabled={busy} onClick={() => issue.mutate()}>{issue.isPending ? "Issuing…" : "Issue invoice"}</Button>}
            {canCancel && <Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={() => cancel.mutate()}>Cancel invoice</Button>}
            {canRefundNow && <Button size="sm" variant="outline" disabled={busy} onClick={() => refund.mutate()}>Mark refunded</Button>}
          </div>

          {canTakePayment && (
            <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-4">
              <div className="space-y-1">
                <label htmlFor="pay-amount" className="text-xs font-medium">Amount (PKR) *</label>
                <input id="pay-amount" type="number" min="0.01" step="0.01" max={Number(invoice.balance)} value={amount} onChange={(e) => setAmount(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="pay-method" className="text-xs font-medium">Method</label>
                <select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value as ApiPaymentMethod)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Bank transfer</option>
                  <option value="INSURANCE">Insurance</option>
                  <option value="ONLINE">Online</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="pay-ref" className="text-xs font-medium">Reference</label>
                <input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="flex items-end">
                <Button size="sm" disabled={busy || !amount || Number(amount) <= 0} onClick={() => pay.mutate()}>{pay.isPending ? "Saving…" : "Record payment"}</Button>
              </div>
            </div>
          )}

          {invoice.status !== "DRAFT" && (
            <div className="space-y-1">
              <label htmlFor="close-reason" className="text-xs font-medium">Cancel / refund reason (optional)</label>
              <input id="close-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
            </div>
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

          {invoice.payments.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-medium">Payments</p>
              <div className="space-y-2">
                {invoice.payments.map((payment) => (
                  <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-xs">
                    <span className="font-medium">PKR {payment.amount} · {payment.method}</span>
                    <span className="text-muted-foreground">
                      {formatDateTime(payment.paidAt)} · by {payment.receivedBy.fullName}
                      {payment.reference ? ` · Ref ${payment.reference}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <Button size="sm" variant="outline" onClick={() => navigate(`/patients/${invoice.patientId}`)}>Open patient chart</Button>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
