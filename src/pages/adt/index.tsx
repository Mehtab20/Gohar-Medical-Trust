import { useDeferredValue, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/data/status-badge";
import { SearchInput } from "@/components/data/search-input";
import { StatCard } from "@/components/data/stat-card";
import { getApiErrorMessage } from "@/lib/api/http";
import {
  dischargeAdmission,
  getAdmission,
  getAdtOverview,
  getAvailableBeds,
  listAdmissions,
  transferAdmission,
  type AdmissionView,
} from "@/lib/api/adt";
import { hasPermission } from "@/lib/api/users";
import { useIdentity } from "@/hooks/use-identity";
import { formatDate, formatDateTime } from "@/lib/utils";
import {
  ArrowUpRight,
  Bed,
  Building2,
  Calendar,
  Clock,
  DoorOpen,
  History,
  Loader2,
  LogOut,
  Search,
  User,
  ArrowRightLeft,
  AlertTriangle,
} from "lucide-react";

type StatusFilter = "ACTIVE" | "DISCHARGED" | "ALL";

const PAGE_SIZE = 20;

const movementLabels: Record<string, string> = {
  ADMIT: "Admitted",
  TRANSFER: "Transferred",
  DISCHARGE: "Discharged",
};

function bedLabel(roomName: string | undefined, bedCode: string | undefined): string {
  const parts = [roomName, bedCode].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "—";
}

export default function WardOverviewPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();

  const canView = hasPermission(identity, "adt.view");
  const canAdmit = hasPermission(identity, "adt.admit");
  const canTransfer = hasPermission(identity, "adt.transfer");
  const canDischarge = hasPermission(identity, "adt.discharge");

  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ACTIVE");
  const [departmentId, setDepartmentId] = useState("");
  const [page, setPage] = useState(1);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [transferFor, setTransferFor] = useState<AdmissionView | null>(null);
  const [transferBedId, setTransferBedId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [dischargeFor, setDischargeFor] = useState<AdmissionView | null>(null);
  const [dischargeSummary, setDischargeSummary] = useState("");
  const [dischargeNotes, setDischargeNotes] = useState("");
  const [actionError, setActionError] = useState("");

  const overviewQuery = useQuery({
    queryKey: ["adt", "overview"],
    queryFn: getAdtOverview,
    enabled: canView,
    retry: false,
  });
  const overview = overviewQuery.data;

  const admissionsQuery = useQuery({
    queryKey: ["adt", "admissions", statusFilter, departmentId, deferredSearch.trim(), page],
    queryFn: () =>
      listAdmissions({
        status: statusFilter === "ALL" ? undefined : statusFilter,
        departmentId: departmentId || undefined,
        search: deferredSearch.trim() || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: canView,
    retry: false,
  });
  const admissions = admissionsQuery.data?.items ?? [];
  const total = admissionsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const detailQuery = useQuery({
    queryKey: ["adt", "admission", expandedId],
    queryFn: () => getAdmission(expandedId as string),
    enabled: canView && Boolean(expandedId),
    retry: false,
  });

  const availableBedsQuery = useQuery({
    queryKey: ["adt", "available-beds"],
    queryFn: () => getAvailableBeds(),
    enabled: canView && Boolean(transferFor),
    retry: false,
  });

  const refreshAdt = () => queryClient.invalidateQueries({ queryKey: ["adt"] });

  const transferMutation = useMutation({
    mutationFn: ({ id, newBedId, reason }: { id: string; newBedId: string; reason: string }) =>
      transferAdmission(id, { newBedId, reason: reason.trim() || undefined }),
    onSuccess: async () => {
      await refreshAdt();
      toast.success("Patient transferred");
      setTransferFor(null);
      setTransferBedId("");
      setTransferReason("");
      setActionError("");
    },
    onError: (err) => setActionError(getApiErrorMessage(err, "Could not transfer the patient.")),
  });

  const dischargeMutation = useMutation({
    mutationFn: ({
      id,
      summary,
      notes,
    }: {
      id: string;
      summary: string;
      notes: string;
    }) =>
      dischargeAdmission(id, {
        dischargeSummary: summary.trim(),
        dischargeNotes: notes.trim() || undefined,
      }),
    onSuccess: async () => {
      await refreshAdt();
      toast.success("Patient discharged");
      setDischargeFor(null);
      setDischargeSummary("");
      setDischargeNotes("");
      setActionError("");
    },
    onError: (err) => setActionError(getApiErrorMessage(err, "Could not discharge the patient.")),
  });

  function openTransfer(admission: AdmissionView) {
    setActionError("");
    setDischargeFor(null);
    setTransferFor(admission);
    setTransferBedId("");
    setTransferReason("");
  }

  function openDischarge(admission: AdmissionView) {
    setActionError("");
    setTransferFor(null);
    setDischargeFor(admission);
    setDischargeSummary("");
    setDischargeNotes("");
  }

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Ward Overview" description="Active admissions, bed occupancy, and patient management" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            You do not have permission to view admissions and wards. Ask an administrator for
            `adt.view`.
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Ward Overview"
        description="Active admissions, bed occupancy, and patient movement"
        actions={
          canAdmit ? (
            <Button onClick={() => navigate("/patients/admit")}>
              <Bed className="mr-2 h-4 w-4" /> Admit Patient
            </Button>
          ) : undefined
        }
      />

      {overviewQuery.isError && (
        <Card className="mb-6 border-destructive/30">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span role="alert">
              {getApiErrorMessage(overviewQuery.error, "Could not load ward occupancy.")}
            </span>
            <Button size="sm" variant="outline" onClick={() => overviewQuery.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Occupancy rate"
          value={overview ? `${overview.occupancyRate}%` : "…"}
          icon={<Bed className="h-4 w-4" />}
          hint={overview ? `${overview.occupiedBeds} of ${overview.totalBeds} beds` : undefined}
        />
        <StatCard
          label="Available beds"
          value={overview?.availableBeds ?? "…"}
          icon={<DoorOpen className="h-4 w-4" />}
          tone="bg-green-50 text-green-600"
        />
        <StatCard
          label="Occupied beds"
          value={overview?.occupiedBeds ?? "…"}
          icon={<User className="h-4 w-4" />}
          tone="bg-amber-50 text-amber-600"
        />
        <StatCard
          label="Active patients"
          value={overview?.activeAdmissions ?? "…"}
          icon={<Calendar className="h-4 w-4" />}
          tone="bg-blue-50 text-blue-600"
          hint={
            overview
              ? `${overview.inpatientAdmissions} inpatient · ${overview.outpatientAdmissions} outpatient`
              : undefined
          }
        />
      </div>

      {overview && overview.departments.length > 0 && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {overview.departments.map((dept) => {
            const rate = dept.totalBeds > 0 ? Math.round((dept.occupiedBeds / dept.totalBeds) * 100) : 0;
            return (
              <Card key={dept.departmentId} className="overflow-hidden">
                <CardContent className="p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">{dept.departmentName}</p>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {dept.availableBeds} free / {dept.totalBeds}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all ${
                        rate > 80 ? "bg-red-500" : rate > 50 ? "bg-amber-500" : "bg-green-500"
                      }`}
                      style={{ width: `${rate}%` }}
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <DoorOpen className="h-5 w-5 text-primary" />
            {statusFilter === "ACTIVE" ? "Currently Admitted" : "Admissions"}
            {!admissionsQuery.isLoading && (
              <span className="text-sm font-normal text-muted-foreground">({total})</span>
            )}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-64">
              <SearchInput
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                placeholder="Search name, MRN, admission no..."
              />
            </div>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as StatusFilter);
                setPage(1);
              }}
              className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
            >
              <option value="ACTIVE">Active only</option>
              <option value="DISCHARGED">Discharged</option>
              <option value="ALL">All admissions</option>
            </select>
            <select
              aria-label="Filter by department"
              value={departmentId}
              onChange={(event) => {
                setDepartmentId(event.target.value);
                setPage(1);
              }}
              className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
            >
              <option value="">All departments</option>
              {(overview?.departments ?? []).map((dept) => (
                <option key={dept.departmentId} value={dept.departmentId}>
                  {dept.departmentName}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {admissionsQuery.isLoading ? (
            <div className="flex justify-center py-12" role="status">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : admissionsQuery.isError ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <AlertTriangle className="h-8 w-8 text-destructive/70" />
              <p className="text-sm text-muted-foreground" role="alert">
                {getApiErrorMessage(admissionsQuery.error, "Could not load admissions.")}
              </p>
              <Button size="sm" variant="outline" onClick={() => admissionsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : admissions.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <Bed className="h-12 w-12 text-muted-foreground/50" />
              <h3 className="mt-4 text-lg font-semibold">
                {search.trim() || departmentId || statusFilter !== "ACTIVE"
                  ? "No admissions match these filters"
                  : "No active admissions"}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {statusFilter === "ACTIVE"
                  ? "No patients are currently admitted with this filter."
                  : "No admission records match this filter."}
              </p>
              {canAdmit && !search.trim() && !departmentId && statusFilter === "ACTIVE" && (
                <Button className="mt-4" onClick={() => navigate("/patients/admit")}>
                  Admit a Patient
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="divide-y divide-border">
                {admissions.map((admission) => {
                  const isExpanded = expandedId === admission.id;
                  const isActive = admission.status === "active";
                  return (
                    <div key={admission.id} className="p-4 transition-colors hover:bg-muted/30">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
                            <User className="h-5 w-5 text-primary" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => navigate(`/patients/${admission.patientId}`)}
                                className="truncate font-medium text-left hover:text-primary hover:underline"
                              >
                                {admission.patient.fullName}
                              </button>
                              <StatusBadge status={admission.status} />
                              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium capitalize text-muted-foreground">
                                {admission.admissionType}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              <span className="font-mono">{admission.admissionNumber}</span>
                              <span>{admission.patient.medicalRecordNumber}</span>
                              <span className="flex items-center gap-1">
                                <Building2 className="h-3 w-3" /> {admission.department.name}
                              </span>
                              <span className="flex items-center gap-1">
                                <Bed className="h-3 w-3" />
                                {bedLabel(admission.room?.name, admission.bed?.bedCode)}
                              </span>
                              <span className="flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {isActive ? "Admitted" : "Admission date"} {formatDate(admission.admissionDate)}
                              </span>
                              {admission.actualDischargeDate && (
                                <span>Discharged {formatDate(admission.actualDischargeDate)}</span>
                              )}
                            </div>
                            {admission.diagnosis && (
                              <p className="mt-1 text-xs text-muted-foreground">
                                <AlertTriangle className="mr-1 inline h-3 w-3" />
                                {admission.diagnosis}
                              </p>
                            )}
                            <p className="mt-1 text-xs text-muted-foreground">
                              Responsible staff:{" "}
                              {admission.admittingDoctor?.fullName ?? admission.admittedBy.fullName}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setExpandedId(isExpanded ? null : admission.id)}
                            aria-expanded={isExpanded}
                          >
                            <History className="mr-1 h-4 w-4" />
                            {isExpanded ? "Hide timeline" : "Timeline"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/patients/${admission.patientId}`)}
                            aria-label={`Open patient chart for ${admission.patient.fullName}`}
                          >
                            <ArrowUpRight className="h-4 w-4" />
                          </Button>
                          {isActive && canTransfer && (
                            <Button variant="outline" size="sm" onClick={() => openTransfer(admission)}>
                              <ArrowRightLeft className="mr-1 h-4 w-4" /> Transfer
                            </Button>
                          )}
                          {isActive && canDischarge && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="border-red-200 text-red-600 hover:bg-red-50"
                              onClick={() => openDischarge(admission)}
                            >
                              <LogOut className="mr-1 h-4 w-4" /> Discharge
                            </Button>
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="mt-4 rounded-lg border bg-muted/20 p-4 sm:ml-13">
                          <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                            <Clock className="h-4 w-4 text-primary" /> Movement timeline
                          </h4>
                          {detailQuery.isLoading ? (
                            <div className="flex justify-center py-4" role="status">
                              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                            </div>
                          ) : detailQuery.isError ? (
                            <div className="flex flex-wrap items-center gap-3 text-sm">
                              <span role="alert" className="text-muted-foreground">
                                {getApiErrorMessage(detailQuery.error, "Could not load the timeline.")}
                              </span>
                              <Button size="sm" variant="outline" onClick={() => detailQuery.refetch()}>
                                Try again
                              </Button>
                            </div>
                          ) : (
                            <>
                              {(detailQuery.data?.movements ?? []).length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                  No movement entries are recorded.
                                </p>
                              ) : (
                                <ol className="space-y-3">
                                  {(detailQuery.data?.movements ?? []).map((movement) => (
                                    <li key={movement.id} className="flex gap-3 text-sm">
                                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-medium">
                                            {movementLabels[movement.movementType] ?? movement.movementType}
                                          </span>
                                          <span className="text-xs text-muted-foreground">
                                            {formatDateTime(movement.occurredAt)}
                                          </span>
                                          <span className="text-xs text-muted-foreground">
                                            by {movement.performedBy.fullName}
                                          </span>
                                        </div>
                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                          {movement.movementType === "ADMIT" &&
                                            `To ${bedLabel(movement.toRoom?.name, movement.toBed?.bedCode)}`}
                                          {movement.movementType === "TRANSFER" &&
                                            `${bedLabel(movement.fromRoom?.name, movement.fromBed?.bedCode)} → ${bedLabel(
                                              movement.toRoom?.name,
                                              movement.toBed?.bedCode,
                                            )}`}
                                          {movement.movementType === "DISCHARGE" &&
                                            `From ${bedLabel(movement.fromRoom?.name, movement.fromBed?.bedCode)}`}
                                        </p>
                                        {movement.reason && (
                                          <p className="mt-0.5 text-xs text-muted-foreground">
                                            Reason: {movement.reason}
                                          </p>
                                        )}
                                        {movement.notes && (
                                          <p className="mt-0.5 text-xs text-muted-foreground">
                                            {movement.notes}
                                          </p>
                                        )}
                                      </div>
                                    </li>
                                  ))}
                                </ol>
                              )}
                              {detailQuery.data?.dischargeSummary && (
                                <div className="mt-4 border-t pt-3 text-sm">
                                  <p className="text-xs font-medium text-muted-foreground">
                                    Discharge summary
                                  </p>
                                  <p className="mt-1 whitespace-pre-wrap">{detailQuery.data.dischargeSummary}</p>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {transferFor?.id === admission.id && (
                        <div className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
                          <p className="mb-3 text-sm font-medium">Transfer patient</p>
                          {availableBedsQuery.isLoading ? (
                            <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                              <Loader2 className="h-4 w-4 animate-spin" /> Loading free beds…
                            </div>
                          ) : availableBedsQuery.isError ? (
                            <div className="flex flex-wrap items-center gap-3 text-sm">
                              <span role="alert" className="text-muted-foreground">
                                {getApiErrorMessage(availableBedsQuery.error, "Could not load free beds.")}
                              </span>
                              <Button size="sm" variant="outline" onClick={() => availableBedsQuery.refetch()}>
                                Try again
                              </Button>
                            </div>
                          ) : (
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div className="space-y-2">
                                <label htmlFor={`transfer-bed-${admission.id}`} className="text-xs font-medium">
                                  New bed *
                                </label>
                                <select
                                  id={`transfer-bed-${admission.id}`}
                                  value={transferBedId}
                                  onChange={(event) => setTransferBedId(event.target.value)}
                                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                                >
                                  <option value="">Select a free bed</option>
                                  {(availableBedsQuery.data ?? []).map((bed) => (
                                    <option key={bed.id} value={bed.id}>
                                      {bed.departmentName} · {bed.roomName} · {bed.bedCode}
                                    </option>
                                  ))}
                                </select>
                                {(availableBedsQuery.data ?? []).length === 0 && (
                                  <p className="text-xs text-muted-foreground">
                                    No free beds are available right now.
                                  </p>
                                )}
                              </div>
                              <div className="space-y-2">
                                <label htmlFor={`transfer-reason-${admission.id}`} className="text-xs font-medium">
                                  Reason (optional)
                                </label>
                                <input
                                  id={`transfer-reason-${admission.id}`}
                                  value={transferReason}
                                  onChange={(event) => setTransferReason(event.target.value)}
                                  placeholder="e.g. Needs monitored bed"
                                  maxLength={500}
                                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                                />
                              </div>
                            </div>
                          )}
                          {actionError && (
                            <p className="mt-2 text-sm text-destructive" role="alert">
                              {actionError}
                            </p>
                          )}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              disabled={!transferBedId || transferMutation.isPending}
                              onClick={() =>
                                transferMutation.mutate({
                                  id: admission.id,
                                  newBedId: transferBedId,
                                  reason: transferReason,
                                })
                              }
                            >
                              {transferMutation.isPending ? "Transferring…" : "Confirm Transfer"}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={transferMutation.isPending}
                              onClick={() => {
                                setTransferFor(null);
                                setActionError("");
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}

                      {dischargeFor?.id === admission.id && (
                        <div className="mt-3 rounded-lg border border-red-200 bg-red-50/50 p-4 dark:border-red-900/40 dark:bg-red-950/10">
                          <p className="mb-3 text-sm font-medium">Discharge patient</p>
                          <div className="space-y-2">
                            <label htmlFor={`discharge-summary-${admission.id}`} className="text-xs font-medium">
                              Discharge summary *
                            </label>
                            <textarea
                              id={`discharge-summary-${admission.id}`}
                              value={dischargeSummary}
                              onChange={(event) => setDischargeSummary(event.target.value)}
                              placeholder="Condition at discharge, treatment given, and follow-up plan"
                              rows={3}
                              maxLength={8000}
                              className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                            />
                          </div>
                          <div className="mt-2 space-y-2">
                            <label htmlFor={`discharge-notes-${admission.id}`} className="text-xs font-medium">
                              Discharge notes (optional)
                            </label>
                            <textarea
                              id={`discharge-notes-${admission.id}`}
                              value={dischargeNotes}
                              onChange={(event) => setDischargeNotes(event.target.value)}
                              placeholder="Medicine instructions or next appointment"
                              rows={2}
                              maxLength={4000}
                              className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                            />
                          </div>
                          {actionError && (
                            <p className="mt-2 text-sm text-destructive" role="alert">
                              {actionError}
                            </p>
                          )}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              className="bg-red-600 hover:bg-red-700"
                              disabled={!dischargeSummary.trim() || dischargeMutation.isPending}
                              onClick={() =>
                                dischargeMutation.mutate({
                                  id: admission.id,
                                  summary: dischargeSummary,
                                  notes: dischargeNotes,
                                })
                              }
                            >
                              {dischargeMutation.isPending ? "Discharging…" : "Confirm Discharge"}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={dischargeMutation.isPending}
                              onClick={() => {
                                setDischargeFor(null);
                                setActionError("");
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t p-3 text-sm">
                  <span className="text-muted-foreground">
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page <= 1 || admissionsQuery.isFetching}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page >= totalPages || admissionsQuery.isFetching}
                      onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Search className="h-3 w-3" /> Search, filter and open a timeline to review every admission and transfer.
      </p>
    </PageContainer>
  );
}
