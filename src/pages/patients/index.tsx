import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/data/data-table";
import { SearchInput } from "@/components/data/search-input";
import { StatusBadge } from "@/components/data/status-badge";
import { EmptyState } from "@/components/data/empty-state";
import { Plus, Users, Phone, Mail, Calendar, UserCircle } from "lucide-react";
import { formatDate, formatPhone } from "@/lib/utils";
import { motion } from "framer-motion";
import { getCurrentIdentity, hasPermission } from "@/lib/api/users";
import { listPatients, mapPatient, type ApiPatientStatus, type PatientView } from "@/lib/api/patients";
import { getApiErrorMessage } from "@/lib/api/http";

const PAGE_SIZE = 25;

const columns: Column<PatientView>[] = [
  {
    key: "mrn",
    header: "MRN",
    sortable: true,
    className: "font-mono text-xs w-32",
    render: (p) => <span className="text-primary font-medium">{p.medicalRecordNumber}</span>,
  },
  {
    key: "name",
    header: "Patient Name",
    sortable: true,
    render: (p) => (
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10">
          <UserCircle className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="font-medium">
            {p.firstName} {p.lastName}
          </p>
          <p className="text-xs text-muted-foreground">
            {p.gender === "male" ? "Male" : p.gender === "female" ? "Female" : "Other"} · {p.dateOfBirth}
          </p>
        </div>
      </div>
    ),
  },
  {
    key: "phone",
    header: "Contact",
    render: (p) => (
      <div className="space-y-1">
        <p className="flex items-center gap-1.5 text-sm">
          <Phone className="h-3.5 w-3.5 text-muted-foreground" />
          {formatPhone(p.phone)}
        </p>
        {p.email && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Mail className="h-3 w-3" />
            {p.email}
          </p>
        )}
      </div>
    ),
  },
  {
    key: "registered",
    header: "Registered",
    sortable: true,
    render: (p) => (
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Calendar className="h-3.5 w-3.5" />
        {formatDate(p.registrationDate)}
      </div>
    ),
  },
  {
    key: "status",
    header: "Status",
    sortable: true,
    className: "w-24",
    render: (p) => <StatusBadge status={p.status} />,
  },
];

const statusFilters: { label: string; value: "" | ApiPatientStatus }[] = [
  { label: "All", value: "" },
  { label: "Active", value: "ACTIVE" },
  { label: "Inactive", value: "INACTIVE" },
  { label: "Deceased", value: "DECEASED" },
];

export default function PatientsPage() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | ApiPatientStatus>("");
  const [page, setPage] = useState(1);

  const identityQuery = useQuery({
    queryKey: ["identity"],
    queryFn: getCurrentIdentity,
    retry: false,
  });
  const identity = identityQuery.data;
  const canView = hasPermission(identity, "patients.view");
  const canCreate = hasPermission(identity, "patients.create");

  const patientsQuery = useQuery({
    queryKey: ["patients", { search: searchTerm.trim(), status: statusFilter, page, pageSize: PAGE_SIZE }],
    queryFn: () =>
      listPatients({
        search: searchTerm.trim() || undefined,
        status: statusFilter || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: canView,
    placeholderData: keepPreviousData,
  });

  const patients = (patientsQuery.data?.items ?? []).map(mapPatient);
  const total = patientsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const isSearching = searchTerm.trim().length > 0;

  return (
    <PageContainer>
      <PageHeader
        title="Patients"
        description="Manage patient records and demographics"
        actions={
          canCreate ? (
            <Button onClick={() => navigate("/patients/new")}>
              <Plus className="mr-2 h-4 w-4" /> Register New Patient
            </Button>
          ) : undefined
        }
      />

      {/* Filters */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <SearchInput
          value={searchTerm}
          onChange={(value) => {
            setSearchTerm(value);
            setPage(1);
          }}
          placeholder="Search by name, MRN, or phone..."
          className="sm:w-80"
        />
        <div className="flex flex-wrap gap-2">
          {statusFilters.map((filter) => (
            <button
              key={filter.value || "all"}
              onClick={() => {
                setStatusFilter(filter.value);
                setPage(1);
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-medium transition-all ${
                statusFilter === filter.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </motion.div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {identityQuery.isError ? (
            <div className="space-y-3 p-6 text-center" role="alert">
              <p className="text-sm text-destructive">
                {getApiErrorMessage(identityQuery.error, "Could not load your permissions.")}
              </p>
              <Button variant="outline" size="sm" onClick={() => identityQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : !canView && !identityQuery.isLoading ? (
            <p className="p-6 text-sm text-muted-foreground" role="alert">
              You do not have permission to view patients.
            </p>
          ) : patientsQuery.isError ? (
            <div className="space-y-3 p-6 text-center" role="alert">
              <p className="text-sm text-destructive">
                {getApiErrorMessage(patientsQuery.error, "Could not load patients.")}
              </p>
              <Button variant="outline" size="sm" onClick={() => patientsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : !patientsQuery.isLoading && total === 0 ? (
            <EmptyState
              icon={<Users className="h-8 w-8 text-muted-foreground/50" />}
              title={isSearching || statusFilter ? "No patients found" : "No patients registered yet"}
              description={
                isSearching || statusFilter
                  ? "Try a different search term or clear the filters."
                  : "Register your first patient to get started."
              }
              action={
                !isSearching && !statusFilter && canCreate ? (
                  <Button onClick={() => navigate("/patients/new")}>
                    <Plus className="mr-2 h-4 w-4" /> Register First Patient
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <DataTable<PatientView>
              columns={columns}
              data={patients}
              isLoading={patientsQuery.isLoading}
              onRowClick={(patient) => navigate(`/patients/${patient.id}`)}
              emptyMessage="No patients found"
            />
          )}
        </CardContent>
      </Card>

      {/* Summary and pages */}
      {(patientsQuery.data?.total ?? 0) > 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground"
        >
          <p>
            Showing {patients.length} of {total} patient{total !== 1 ? "s" : ""}
            {isSearching && ` matching "${searchTerm.trim()}"`}
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1 || patientsQuery.isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <span>
              Page {page} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages || patientsQuery.isFetching}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </motion.div>
      )}
    </PageContainer>
  );
}
