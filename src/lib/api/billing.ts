import { apiRequest } from "./http";

export type ApiInvoiceStatus =
  | "DRAFT"
  | "ISSUED"
  | "PARTIAL_PAID"
  | "PAID"
  | "OVERDUE"
  | "CANCELLED"
  | "REFUNDED";

export type ApiPaymentMethod = "CASH" | "CARD" | "BANK_TRANSFER" | "INSURANCE" | "ONLINE";

export interface ApiInvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
}

export interface ApiPayment {
  id: string;
  invoiceId: string;
  amount: string;
  method: ApiPaymentMethod;
  reference: string | null;
  notes: string | null;
  paidAt: string;
  receivedBy: { id: string; fullName: string };
}

export interface ApiInvoice {
  id: string;
  invoiceNumber: string;
  patientId: string;
  status: ApiInvoiceStatus;
  discount: string;
  tax: string;
  subtotal: string;
  totalAmount: string;
  paidAmount: string;
  dueDate: string | null;
  notes: string | null;
  insuranceProvider: string | null;
  insuranceClaimNumber: string | null;
  createdAt: string;
  updatedAt: string;
  patient: {
    id: string;
    medicalRecordNumber: string;
    firstName: string;
    lastName: string;
    phone: string;
    gender: string;
    dateOfBirth: string;
  };
  createdBy: { id: string; fullName: string };
  items: ApiInvoiceItem[];
  payments?: ApiPayment[];
}

export interface InvoiceView extends ApiInvoice {
  patientName: string;
  statusKey: string;
  balance: string;
  items: ApiInvoiceItem[];
  payments: ApiPayment[];
}

export function mapInvoice(row: ApiInvoice): InvoiceView {
  const total = Number(row.totalAmount);
  const paid = Number(row.paidAmount);
  return {
    ...row,
    patientName: `${row.patient.firstName} ${row.patient.lastName}`,
    statusKey: row.status.toLowerCase().replace(/_/g, ""),
    balance: Math.max(0, total - paid).toFixed(2),
    items: row.items ?? [],
    payments: row.payments ?? [],
  };
}

function qs(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") q.set(k, String(v));
  }
  const text = q.toString();
  return text ? `?${text}` : "";
}

export async function listInvoices(
  params: { status?: ApiInvoiceStatus; patientId?: string; search?: string; page?: number; pageSize?: number } = {},
) {
  const result = await apiRequest<{ items: ApiInvoice[]; total: number; page: number; pageSize: number }>(
    `/invoices${qs({ ...params })}`,
  );
  return { ...result, items: result.items.map(mapInvoice) };
}

export interface BillingOverview {
  total: number;
  draft: number;
  issued: number;
  partialPaid: number;
  paid: number;
  cancelled: number;
  refunded: number;
  outstanding: string;
  collectedToday: string;
}

export function getBillingOverview(): Promise<BillingOverview> {
  return apiRequest<BillingOverview>("/invoices/overview");
}

export async function getInvoice(id: string): Promise<InvoiceView> {
  return mapInvoice(await apiRequest<ApiInvoice>(`/invoices/${encodeURIComponent(id)}`));
}

export async function createInvoice(input: {
  patientId: string;
  items: { description: string; quantity: number; unitPrice: number }[];
  discount?: number;
  tax?: number;
  dueDate?: string;
  notes?: string;
  insuranceProvider?: string;
  insuranceClaimNumber?: string;
}): Promise<InvoiceView> {
  return mapInvoice(
    await apiRequest<ApiInvoice>("/invoices", { method: "POST", body: JSON.stringify(input) }),
  );
}

export async function issueInvoice(id: string): Promise<InvoiceView> {
  return mapInvoice(await apiRequest<ApiInvoice>(`/invoices/${encodeURIComponent(id)}/issue`, { method: "PATCH" }));
}

export async function recordPayment(
  id: string,
  input: { amount: number; method: ApiPaymentMethod; reference?: string; notes?: string },
): Promise<InvoiceView> {
  return mapInvoice(
    await apiRequest<ApiInvoice>(`/invoices/${encodeURIComponent(id)}/payments`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  );
}

export async function cancelInvoice(id: string, reason?: string): Promise<InvoiceView> {
  return mapInvoice(
    await apiRequest<ApiInvoice>(`/invoices/${encodeURIComponent(id)}/cancel`, {
      method: "PATCH",
      body: JSON.stringify({ reason }),
    }),
  );
}

export async function refundInvoice(id: string, reason?: string): Promise<InvoiceView> {
  return mapInvoice(
    await apiRequest<ApiInvoice>(`/invoices/${encodeURIComponent(id)}/refund`, {
      method: "PATCH",
      body: JSON.stringify({ reason }),
    }),
  );
}
