import { useDeferredValue, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SearchInput } from "@/components/data/search-input";
import { EmptyBlock, ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDate } from "@/lib/utils";
import { ClipboardList, Plus } from "lucide-react";
import {
  RECORD_TYPE_LABELS,
  listMedicalRecords,
  type ApiMedicalRecordType,
} from "@/lib/api/medical-records";

export default function MedicalRecordsPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canView = canUse(identity, "medical_records.view");
  const canCreate = canUse(identity, "medical_records.create");
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [recordType, setRecordType] = useState<ApiMedicalRecordType | "">("");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  const query = useQuery({
    queryKey: ["medical-records", deferred.trim(), recordType, page],
    queryFn: () =>
      listMedicalRecords({
        search: deferred.trim() || undefined,
        recordType: recordType || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Medical Records" description="Clinical notes and patient history" />
        <PermissionCard permission="medical_records.view" />
      </PageContainer>
    );
  }

  const items = query.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE_SIZE));

  return (
    <PageContainer>
      <PageHeader
        title="Medical Records"
        description="Clinical notes and patient history"
        actions={
          canCreate ? (
            <Button onClick={() => navigate("/medical-records/new")}>
              <Plus className="mr-2 h-4 w-4" /> New Record
            </Button>
          ) : undefined
        }
      />
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-72">
              <SearchInput
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                placeholder="Search patient, MRN, diagnosis..."
              />
            </div>
            <select
              aria-label="Filter by record type"
              value={recordType}
              onChange={(event) => {
                setRecordType(event.target.value as ApiMedicalRecordType | "");
                setPage(1);
              }}
              className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
            >
              <option value="">All types</option>
              {(Object.keys(RECORD_TYPE_LABELS) as ApiMedicalRecordType[]).map((key) => (
                <option key={key} value={key}>
                  {RECORD_TYPE_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <div className="mt-4">
        {query.isLoading ? (
          <LoadingBlock />
        ) : query.isError ? (
          <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Could not load medical records." />
        ) : items.length === 0 ? (
          <Card>
            <CardContent>
              <EmptyBlock
                icon={<ClipboardList className="h-10 w-10 text-muted-foreground/50" />}
                title="No medical records found"
                description="Clinical notes appear here after a doctor or nurse creates them."
                action={
                  canCreate ? (
                    <Button onClick={() => navigate("/medical-records/new")}>New Record</Button>
                  ) : undefined
                }
              />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="divide-y p-0">
              {items.map((record) => (
                <button
                  key={record.id}
                  type="button"
                  onClick={() => navigate(`/medical-records/${record.id}`)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-muted/40"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{record.patientName}</span>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {record.recordTypeLabel}
                      </span>
                      {record.isConfidential && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                          Confidential
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {record.patient.medicalRecordNumber} · {record.doctor.fullName}
                      {record.diagnosis ? ` · ${record.diagnosis}` : ""}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">{formatDate(record.createdAt)}</span>
                </button>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
      {totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
