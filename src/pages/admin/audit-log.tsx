import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data/data-table";
import { EmptyState } from "@/components/data/empty-state";
import { StatCard } from "@/components/data/stat-card";
import { StatusBadge } from "@/components/data/status-badge";
import { NativeSelect } from "@/components/ui/native-select";
import { ScrollText } from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import { useIdentity } from "@/hooks/use-identity";
import { hasPermission } from "@/lib/api/users";
import { getAuditLogStats, listAuditLogs, type ApiAuditLog } from "@/lib/api/audit";
import { getApiErrorMessage } from "@/lib/api/http";

interface AuditRow extends ApiAuditLog {
  _id: string;
}

export default function AuditLogPage() {
  const identity = useIdentity();
  const canView = hasPermission(identity, "audit_logs.view");
  const [entityType, setEntityType] = useState("");

  const logsQuery = useQuery({
    queryKey: ["audit-logs", "list", { limit: 200 }],
    queryFn: () => listAuditLogs({ limit: 200 }),
    enabled: canView,
    retry: false,
  });
  const statsQuery = useQuery({
    queryKey: ["audit-logs", "stats"],
    queryFn: getAuditLogStats,
    enabled: canView,
    retry: false,
  });

  const logs: AuditRow[] = useMemo(
    () => (logsQuery.data?.items ?? []).map((item) => ({ ...item, _id: item.id })),
    [logsQuery.data],
  );

  const entityTypes = useMemo(
    () => [...new Set(logs.map((item) => item.resourceType))].sort(),
    [logs],
  );

  const rows = useMemo(
    () => (entityType ? logs.filter((item) => item.resourceType === entityType) : logs),
    [logs, entityType],
  );

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Audit Log" description="Recorded changes across the system" />
        <Card>
          <CardContent className="p-6">
            <p className="text-sm text-muted-foreground" role="alert">
              You do not have permission to view the audit log.
            </p>
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="Audit Log" description="Recorded changes across the system" />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Entries"
          value={statsQuery.data?.total ?? "—"}
          icon={<ScrollText className="h-4 w-4" />}
        />
        <StatCard
          label="Today"
          value={statsQuery.data?.today ?? "—"}
          icon={<ScrollText className="h-4 w-4" />}
          tone="bg-blue-50 text-blue-600"
        />
        <StatCard
          label="Creates"
          value={statsQuery.data?.creates ?? "—"}
          icon={<ScrollText className="h-4 w-4" />}
          tone="bg-green-50 text-green-600"
        />
        <StatCard
          label="Deletes"
          value={statsQuery.data?.deletes ?? "—"}
          icon={<ScrollText className="h-4 w-4" />}
          tone="bg-red-50 text-red-600"
        />
      </div>

      <div className="mb-4 w-full sm:w-64">
        <NativeSelect
          aria-label="Filter by record type"
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
        >
          <option value="">All record types</option>
          {entityTypes.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </NativeSelect>
      </div>

      <Card>
        <CardContent className="p-0">
          {logsQuery.isLoading ? (
            <div className="flex min-h-[30vh] items-center justify-center" role="status">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            </div>
          ) : logsQuery.isError ? (
            <div className="flex flex-col items-center gap-3 p-10 text-center">
              <p className="text-sm text-destructive" role="alert">
                {getApiErrorMessage(logsQuery.error, "Could not load the audit log.")}
              </p>
              <Button variant="outline" onClick={() => logsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<ScrollText className="h-10 w-10 text-muted-foreground/60" />}
              title="No audit entries"
              description="Changes made in the system appear here."
            />
          ) : (
            <DataTable
              columns={[
                {
                  key: "time",
                  header: "Time",
                  render: (item) => formatDateTime(item.createdAt),
                },
                {
                  key: "user",
                  header: "User",
                  render: (item) => (
                    <div>
                      <p className="font-medium">{item.actorEmail ?? "System"}</p>
                      <p className="text-xs text-muted-foreground">
                        {(item.actorRole ?? "system").replace(/_/g, " ")}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "action",
                  header: "Action",
                  render: (item) => <StatusBadge status={item.action} />,
                },
                {
                  key: "entity",
                  header: "Record type",
                  render: (item) => (
                    <span className="font-mono text-xs">{item.resourceType}</span>
                  ),
                },
                {
                  key: "id",
                  header: "Record ID",
                  render: (item) => (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {item.resourceId ? `${item.resourceId.slice(0, 12)}…` : "—"}
                    </span>
                  ),
                },
              ]}
              data={rows}
            />
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
