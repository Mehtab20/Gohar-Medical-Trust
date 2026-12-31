import { apiRequest } from "./http";

export interface ApiAuditLog {
  id: string;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  ipAddress: string | null;
  requestId: string | null;
  isBreakGlass: boolean;
  justification: string | null;
  createdAt: string;
}

export interface AuditLogList {
  items: ApiAuditLog[];
  nextCursor: string | null;
}

export interface AuditLogStats {
  total: number;
  today: number;
  creates: number;
  deletes: number;
}

export interface ListAuditLogsParams {
  limit?: number;
  cursor?: string;
  resourceType?: string;
}

function queryString(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text.length > 0 ? `?${text}` : "";
}

/** Newest audit entries with cursor pagination. */
export function listAuditLogs(params: ListAuditLogsParams = {}): Promise<AuditLogList> {
  return apiRequest<AuditLogList>(
    `/audit-logs${queryString({
      limit: params.limit,
      cursor: params.cursor,
      resourceType: params.resourceType,
    })}`,
  );
}

/** Newest audit entries for the dashboard activity card. */
export function listRecentAuditLogs(limit = 8): Promise<AuditLogList> {
  return listAuditLogs({ limit });
}

/** Counters for the audit log screen. */
export function getAuditLogStats(): Promise<AuditLogStats> {
  return apiRequest<AuditLogStats>("/audit-logs/stats");
}
