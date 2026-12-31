import { apiRequest } from "./http";

export type ApiInventoryCategory =
  | "MEDICATION"
  | "SURGICAL"
  | "PPE"
  | "EQUIPMENT"
  | "LAB_SUPPLY"
  | "GENERAL";

export interface ApiInventoryTransaction {
  id: string;
  type: "IN" | "OUT" | "ADJUST";
  quantity: number;
  balanceAfter: number;
  reason: string | null;
  createdAt: string;
  performedBy: { id: string; fullName: string };
}

export interface ApiInventoryItem {
  id: string;
  code: string;
  name: string;
  category: ApiInventoryCategory;
  unit: string;
  quantityOnHand: number;
  reorderLevel: number;
  unitPrice: string;
  supplierId: string | null;
  expiryDate: string | null;
  location: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  supplier: { id: string; name: string } | null;
  transactions?: ApiInventoryTransaction[];
}

export interface InventoryItemView extends ApiInventoryItem {
  statusKey: "in_stock" | "low_stock" | "out_of_stock";
  transactions: ApiInventoryTransaction[];
}

export function mapInventoryItem(row: ApiInventoryItem): InventoryItemView {
  return {
    ...row,
    statusKey:
      row.quantityOnHand === 0 ? "out_of_stock" : row.quantityOnHand <= row.reorderLevel ? "low_stock" : "in_stock",
    transactions: row.transactions ?? [],
  };
}

export interface ApiSupplier {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  isActive: boolean;
  _count?: { items: number };
}

function qs(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") q.set(k, String(v));
  }
  const text = q.toString();
  return text ? `?${text}` : "";
}

export async function listInventoryItems(
  params: { category?: ApiInventoryCategory; search?: string; stock?: "low" | "out" | "all"; page?: number; pageSize?: number } = {},
) {
  const result = await apiRequest<{ items: ApiInventoryItem[]; total: number; page: number; pageSize: number }>(
    `/inventory/items${qs({ ...params })}`,
  );
  return { ...result, items: result.items.map(mapInventoryItem) };
}

export function getInventoryOverview(): Promise<{
  totalItems: number;
  lowStock: number;
  outOfStock: number;
  inStock: number;
  stockValue: string;
}> {
  return apiRequest("/inventory/overview");
}

export async function getInventoryItem(id: string): Promise<InventoryItemView> {
  return mapInventoryItem(await apiRequest<ApiInventoryItem>(`/inventory/items/${encodeURIComponent(id)}`));
}

export async function createInventoryItem(input: {
  code?: string;
  name: string;
  category?: ApiInventoryCategory;
  unit?: string;
  quantityOnHand?: number;
  reorderLevel?: number;
  unitPrice?: number;
  supplierId?: string;
  expiryDate?: string;
  location?: string;
  notes?: string;
}): Promise<InventoryItemView> {
  return mapInventoryItem(
    await apiRequest<ApiInventoryItem>("/inventory/items", { method: "POST", body: JSON.stringify(input) }),
  );
}

export async function updateInventoryItem(
  id: string,
  input: Partial<{
    name: string;
    category: ApiInventoryCategory;
    unit: string;
    reorderLevel: number;
    unitPrice: number;
    supplierId: string;
    expiryDate: string;
    location: string;
    notes: string;
  }>,
): Promise<InventoryItemView> {
  return mapInventoryItem(
    await apiRequest<ApiInventoryItem>(`/inventory/items/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  );
}

export async function recordStockMovement(
  id: string,
  input: { type: "IN" | "OUT" | "ADJUST"; quantity: number; reason?: string },
): Promise<InventoryItemView> {
  return mapInventoryItem(
    await apiRequest<ApiInventoryItem>(`/inventory/items/${encodeURIComponent(id)}/transactions`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  );
}

export function listSuppliers(): Promise<ApiSupplier[]> {
  return apiRequest<ApiSupplier[]>("/inventory/suppliers");
}

export function createSupplier(input: {
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
}): Promise<ApiSupplier> {
  return apiRequest<ApiSupplier>("/inventory/suppliers", { method: "POST", body: JSON.stringify(input) });
}

export function updateSupplier(
  id: string,
  input: Partial<{ name: string; contactPerson: string; phone: string; email: string; address: string; isActive: boolean }>,
): Promise<ApiSupplier> {
  return apiRequest<ApiSupplier>(`/inventory/suppliers/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
