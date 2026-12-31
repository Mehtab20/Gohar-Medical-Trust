import { apiRequest } from "./http";

export type PurchaseOrderStatus = "DRAFT" | "ORDERED" | "RECEIVED" | "CANCELLED";

export interface ApiPurchaseOrderLine {
  id: string;
  itemId: string;
  quantity: number;
  unitCost: string;
  receivedQuantity: number;
  lineTotal: string;
  item: { id: string; code: string; name: string; unit: string };
}

export interface ApiPurchaseOrder {
  id: string;
  orderNumber: string;
  supplierId: string;
  status: PurchaseOrderStatus;
  expectedDate: string | null;
  notes: string | null;
  orderedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  total: string;
  supplier: { id: string; name: string };
  createdBy: { id: string; fullName: string } | null;
  items: ApiPurchaseOrderLine[];
}

export interface ProcurementOverview {
  totalOrders: number;
  draftOrders: number;
  orderedOrders: number;
  receivedOrders: number;
  cancelledOrders: number;
  openValue: string;
}

export interface PurchaseOrderLineInput {
  itemId: string;
  quantity: number;
  unitCost: number;
}

export function getProcurementOverview(): Promise<ProcurementOverview> {
  return apiRequest("/procurement/overview");
}

export function listPurchaseOrders(params: { status?: PurchaseOrderStatus; search?: string } = {}): Promise<ApiPurchaseOrder[]> {
  const q = new URLSearchParams();
  if (params.status) q.set("status", params.status);
  if (params.search) q.set("search", params.search);
  const text = q.toString();
  return apiRequest(`/procurement/orders${text ? `?${text}` : ""}`);
}

export function getPurchaseOrder(id: string): Promise<ApiPurchaseOrder> {
  return apiRequest(`/procurement/orders/${encodeURIComponent(id)}`);
}

export function createPurchaseOrder(input: {
  supplierId: string;
  expectedDate?: string;
  notes?: string;
  items: PurchaseOrderLineInput[];
}): Promise<ApiPurchaseOrder> {
  return apiRequest("/procurement/orders", { method: "POST", body: JSON.stringify(input) });
}

export function updatePurchaseOrder(
  id: string,
  input: Partial<{ supplierId: string; expectedDate: string; notes: string; items: PurchaseOrderLineInput[] }>,
): Promise<ApiPurchaseOrder> {
  return apiRequest(`/procurement/orders/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function markPurchaseOrderOrdered(id: string): Promise<ApiPurchaseOrder> {
  return apiRequest(`/procurement/orders/${encodeURIComponent(id)}/order`, { method: "POST", body: "{}" });
}

export function cancelPurchaseOrder(id: string): Promise<ApiPurchaseOrder> {
  return apiRequest(`/procurement/orders/${encodeURIComponent(id)}/cancel`, { method: "POST", body: "{}" });
}

export function receivePurchaseOrder(id: string): Promise<ApiPurchaseOrder> {
  return apiRequest(`/procurement/orders/${encodeURIComponent(id)}/receive`, { method: "POST", body: "{}" });
}
