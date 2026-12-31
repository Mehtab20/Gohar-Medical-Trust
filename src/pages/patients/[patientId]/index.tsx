import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/data/status-badge";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  Edit,
  Phone,
  Mail,
  Calendar,
  MapPin,
  Heart,
  AlertTriangle,
  User,
  Activity,
  Clock,
  UserCircle,
  ShieldAlert,
  DoorOpen,
  Bed,
  FileText,
  Stethoscope,
  Building2,
} from "lucide-react";
import { formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { motion } from "framer-motion";
import { getCurrentIdentity, hasPermission } from "@/lib/api/users";
import {
  archivePatient,
  getPatient,
  mapPatient,
  setPatientStatus,
  type PatientView,
} from "@/lib/api/patients";
import { getApiErrorMessage } from "@/lib/api/http";
import { getPatientAdmissions, type AdmissionView } from "@/lib/api/adt";
import { getPatientAppointments, APPOINTMENT_TYPE_LABELS } from "@/lib/api/appointments";
import { getPatientMedicalRecords, RECORD_TYPE_LABELS } from "@/lib/api/medical-records";
import { listInvoices } from "@/lib/api/billing";
import { useIdentity } from "@/hooks/use-identity";

type Tab = "overview" | "medical" | "appointments" | "billing" | "adt";

interface MedicalRecordSummary {
  _id: string;
  recordType: string;
  diagnosis?: string | null;
  symptoms: string[];
  createdAt: number;
}

const tabs: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "adt", label: "Admission" },
  { key: "medical", label: "Medical History" },
  { key: "appointments", label: "Appointments" },
  { key: "billing", label: "Billing" },
];

const recordTypeLabels: Record<string, string> = {
  consultation: "Consultation",
  admission: "Admission Note",
  discharge_summary: "Discharge Summary",
  surgery: "Surgery Report",
  followup: "Follow-up",
  lab_report: "Lab Report",
  imaging_report: "Imaging Report",
};

const recordTypeColors: Record<string, string> = {
  consultation: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  admission: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
  discharge_summary: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
  surgery: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  followup: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  lab_report: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-400",
  imaging_report: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400",
};

export default function PatientDetailPage() {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<Tab>("overview");

  const identity = useQuery({ queryKey: ["identity"], queryFn: getCurrentIdentity, retry: false }).data;
  const canEdit = hasPermission(identity, "patients.update");
  const canDelete = hasPermission(identity, "patients.delete");

  const patientQuery = useQuery({
    queryKey: ["patients", patientId],
    queryFn: () => getPatient(patientId as string),
    enabled: Boolean(patientId),
    retry: false,
  });
  const patient = patientQuery.data ? mapPatient(patientQuery.data) : undefined;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["patients"] }),
      queryClient.invalidateQueries({ queryKey: ["patients", patientId] }),
    ]);

  const statusMutation = useMutation({
    mutationFn: (status: "ACTIVE" | "INACTIVE") => setPatientStatus(patientId as string, status),
    onSuccess: async () => {
      await refresh();
      toast.success("Patient status updated");
    },
    onError: (error) => toast.error(getApiErrorMessage(error, "Could not change the status.")),
  });

  const archiveMutation = useMutation({
    mutationFn: () => archivePatient(patientId as string),
    onSuccess: async () => {
      await refresh();
      toast.success("Patient archived");
      navigate("/patients");
    },
    onError: (error) => toast.error(getApiErrorMessage(error, "Could not archive the patient.")),
  });

  if (!patientId) {
    navigate("/patients");
    return null;
  }

  if (patientQuery.isLoading) {
    return (
      <PageContainer>
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      </PageContainer>
    );
  }

  if (patientQuery.isError || !patient) {
    return (
      <PageContainer>
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4">
          <ShieldAlert className="h-12 w-12 text-muted-foreground/50" />
          <h2 className="text-lg font-semibold">Patient Not Found</h2>
          <p className="text-sm text-muted-foreground">
            {getApiErrorMessage(
              patientQuery.error,
              "This patient record does not exist or has been archived.",
            )}
          </p>
          <Button onClick={() => navigate("/patients")} variant="outline">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Patients
          </Button>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {/* Back navigation */}
      <button
        onClick={() => navigate("/patients")}
        className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Patients
      </button>

      {/* Patient header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-6"
      >
        <Card className="overflow-hidden">
          <div className="h-2 bg-gradient-to-r from-primary via-secondary to-accent" />
          <CardContent className="p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                  <UserCircle className="h-8 w-8 text-primary" />
                </div>
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold">
                      {patient.firstName} {patient.lastName}
                    </h1>
                    <StatusBadge status={patient.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    MRN:{" "}
                    <span className="font-mono font-medium text-primary">
                      {patient.medicalRecordNumber}
                    </span>
                  </p>
                  <div className="mt-3 flex flex-wrap gap-4 text-sm">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <User className="h-3.5 w-3.5" />
                      {patient.gender === "male" ? "Male" : patient.gender === "female" ? "Female" : "Other"}
                    </span>
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Calendar className="h-3.5 w-3.5" />
                      DOB: {patient.dateOfBirth}
                    </span>
                    {patient.bloodGroup && (
                      <Badge variant="outline" className="gap-1">
                        <Heart className="h-3 w-3 text-red-500" />
                        {patient.bloodGroup}
                      </Badge>
                    )}
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" />
                      Registered {formatDate(patient.registrationDate)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {canEdit && (
                  <>
                    <Button variant="outline" onClick={() => navigate(`/patients/${patient.id}/edit`)}>
                      <Edit className="mr-2 h-4 w-4" /> Edit
                    </Button>
                    <Button
                      variant="outline"
                      disabled={statusMutation.isPending}
                      onClick={() =>
                        statusMutation.mutate(patient.status === "active" ? "INACTIVE" : "ACTIVE")
                      }
                    >
                      {statusMutation.isPending
                        ? "Saving…"
                        : patient.status === "active"
                          ? "Mark inactive"
                          : "Mark active"}
                    </Button>
                  </>
                )}
                {canDelete && (
                  <Button
                    variant="outline"
                    className="text-destructive"
                    disabled={archiveMutation.isPending}
                    onClick={() => {
                      const ok = window.confirm(
                        `Archive ${patient.fullName}? The record stays in history and is no longer shown in the list.`,
                      );
                      if (ok) archiveMutation.mutate();
                    }}
                  >
                    {archiveMutation.isPending ? "Archiving…" : "Archive"}
                  </Button>
                )}
              </div>
            </div>

            {/* Quick contact info */}
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <span className="flex items-center gap-1.5">
                <Phone className="h-4 w-4 text-muted-foreground" />
                {formatPhone(patient.phone)}
              </span>
              {patient.email && (
                <span className="flex items-center gap-1.5">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  {patient.email}
                </span>
              )}
              {(patient.address.city || patient.address.state) && (
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  {[patient.address.city, patient.address.state].filter(Boolean).join(", ")}
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Tabs */}
      <div className="mb-6 flex border-b border-border">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-3 text-sm font-medium transition-colors relative ${
              activeTab === tab.key ? "text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
            {activeTab === tab.key && (
              <motion.div
                layoutId="activePatientTab"
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary"
              />
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "overview" && <OverviewTab patient={patient} />}
      {activeTab === "adt" && <AdmissionTab patientId={patient.id} />}
      {activeTab === "medical" && <MedicalTab patientId={patient.id} />}
      {activeTab === "appointments" && <AppointmentsTab patientId={patient.id} />}
      {activeTab === "billing" && <BillingTab patientId={patient.id} />}
    </PageContainer>
  );
}

/** Shown when a patient has no row in the old Convex system. */
function NotLinkedCard({ area }: { area: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center py-12 text-center">
        <FileText className="h-12 w-12 text-muted-foreground/50" />
        <h3 className="mt-4 text-lg font-semibold">No linked {area} yet</h3>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          This patient was registered in the new system. {area} stays in the old system for now
          and moves with its own module.
        </p>
      </CardContent>
    </Card>
  );
}

// ── Appointments Tab (REST appointments) ──────────────────────────────────
function AppointmentsTab({ patientId }: { patientId: string }) {
  const nav = useNavigate();
  const identity = useIdentity();
  const canView = hasPermission(identity, "appointments.view");
  const canCreate = hasPermission(identity, "appointments.create");

  const appointmentsQuery = useQuery({
    queryKey: ["appointments", "patient", patientId],
    queryFn: () => getPatientAppointments(patientId),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          You do not have permission to view appointments. Ask an administrator for
          `appointments.view`.
        </CardContent>
      </Card>
    );
  }

  if (appointmentsQuery.isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center" role="status">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (appointmentsQuery.isError) {
    return (
      <Card className="border-destructive/30">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span role="alert" className="text-muted-foreground">
            {getApiErrorMessage(appointmentsQuery.error, "Could not load appointment history.")}
          </span>
          <Button size="sm" variant="outline" onClick={() => appointmentsQuery.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const appointments = appointmentsQuery.data ?? [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{appointments.length} appointment(s)</p>
        {canCreate && (
          <Button size="sm" onClick={() => nav("/appointments/new")}>
            <Calendar className="mr-2 h-4 w-4" /> Book Appointment
          </Button>
        )}
      </div>

      {appointments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-12 text-center">
            <Calendar className="h-12 w-12 text-muted-foreground/50" />
            <h3 className="mt-4 text-lg font-semibold">No Appointments</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              This patient has no appointment records yet.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {appointments.map((appointment) => (
            <button
              key={appointment.id}
              type="button"
              onClick={() => nav(`/appointments/${appointment.id}`)}
              className="w-full text-left"
            >
              <Card className="transition-shadow hover:shadow-md">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">
                        {formatDate(new Date(`${appointment.date}T00:00:00`))} · {appointment.startTime}
                        –{appointment.endTime}
                      </span>
                      <StatusBadge status={appointment.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {appointment.doctor.fullName} · {appointment.department.name} ·{" "}
                      {APPOINTMENT_TYPE_LABELS[appointment.appointmentType]}
                    </p>
                    {appointment.reason && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{appointment.reason}</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Medical History Tab (REST medical records) ──────────────────────────────────
function MedicalTab({ patientId }: { patientId: string }) {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canView = hasPermission(identity, "medical_records.view");
  const canCreate = hasPermission(identity, "medical_records.create");
  const recordsQuery = useQuery({
    queryKey: ["medical-records", "patient", patientId],
    queryFn: () => getPatientMedicalRecords(patientId),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          You do not have permission to view medical records. Ask an administrator for `medical_records.view`.
        </CardContent>
      </Card>
    );
  }
  if (recordsQuery.isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center" role="status">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (recordsQuery.isError) {
    return (
      <Card className="border-destructive/30">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span role="alert" className="text-muted-foreground">
            {getApiErrorMessage(recordsQuery.error, "Could not load medical history.")}
          </span>
          <Button size="sm" variant="outline" onClick={() => recordsQuery.refetch()}>Try again</Button>
        </CardContent>
      </Card>
    );
  }
  const records = recordsQuery.data ?? [];

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{records.length} record(s)</p>
        {canCreate && (
          <Button size="sm" onClick={() => navigate(`/medical-records/new?patientId=${patientId}`)}>
            <FileText className="mr-2 h-4 w-4" /> New Record
          </Button>
        )}
      </div>
      {records.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-12 text-center">
            <FileText className="h-12 w-12 text-muted-foreground/50" />
            <h3 className="mt-4 text-lg font-semibold">No Medical Records</h3>
            <p className="mt-1 text-sm text-muted-foreground">No records have been created for this patient yet.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {records.map((record) => (
            <button key={record.id} onClick={() => navigate(`/medical-records/${record.id}`)} className="w-full text-left">
              <Card className="transition-shadow hover:shadow-md">
                <CardContent className="flex items-start gap-3 p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <Stethoscope className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                        {RECORD_TYPE_LABELS[record.recordType] ?? record.recordType}
                      </span>
                      <span className="text-xs text-muted-foreground">{formatDate(record.createdAt)} · {record.doctor.fullName}</span>
                      {record.isConfidential && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Confidential</span>}
                    </div>
                    {record.diagnosis && <p className="mt-1 text-sm font-medium line-clamp-1">{record.diagnosis}</p>}
                    {record.symptoms.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">{record.symptoms.join(", ")}</p>}
                  </div>
                </CardContent>
              </Card>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Billing Tab (REST invoices) ──────────────────────────────────
function BillingTab({ patientId }: { patientId: string }) {
  const nav = useNavigate();
  const identity = useIdentity();
  const canView = hasPermission(identity, "billing.view");
  const canCreate = hasPermission(identity, "billing.create");
  const invoicesQuery = useQuery({
    queryKey: ["billing", "patient", patientId],
    queryFn: () => listInvoices({ patientId, page: 1, pageSize: 50 }),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          You do not have permission to view billing history. Ask an administrator for `billing.view`.
        </CardContent>
      </Card>
    );
  }
  if (invoicesQuery.isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center" role="status">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (invoicesQuery.isError) {
    return (
      <Card className="border-destructive/30">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span role="alert" className="text-muted-foreground">
            {getApiErrorMessage(invoicesQuery.error, "Could not load billing history.")}
          </span>
          <Button size="sm" variant="outline" onClick={() => invoicesQuery.refetch()}>Try again</Button>
        </CardContent>
      </Card>
    );
  }
  const invoices = invoicesQuery.data?.items ?? [];
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{invoices.length} invoice(s)</p>
        {canCreate && (
          <Button size="sm" onClick={() => nav("/billing/new")}>New Invoice</Button>
        )}
      </div>
      {invoices.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center py-12 text-center">
          <Activity className="h-12 w-12 text-muted-foreground/50" />
          <h3 className="mt-4 text-lg font-semibold">No Invoices</h3>
          <p className="mt-1 text-sm text-muted-foreground">This patient has no invoices yet.</p>
        </CardContent></Card>
      ) : (
        <div className="space-y-3">
          {invoices.map((invoice) => (
            <button key={invoice.id} type="button" onClick={() => nav(`/billing/${invoice.id}`)} className="w-full text-left">
              <Card className="transition-shadow hover:shadow-md">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{invoice.invoiceNumber}</span>
                      <StatusBadge status={invoice.statusKey} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{formatDate(invoice.createdAt)}</p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-medium">PKR {invoice.totalAmount}</p>
                    <p className="text-xs text-muted-foreground">Balance PKR {invoice.balance}</p>
                  </div>
                </CardContent>
              </Card>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Admission Tab (REST ADT) ──────────────────────────────────
function locatedText(admission: AdmissionView): string {
  const room = admission.room
    ? `${admission.room.name}${admission.room.floor ? ` (Floor ${admission.room.floor})` : ""}`
    : null;
  const place = [room, admission.bed?.bedCode].filter(Boolean).join(" · ");
  return place || "No bed assigned";
}

function AdmissionTab({ patientId }: { patientId: string }) {
  const nav = useNavigate();
  const identity = useIdentity();
  const canView = hasPermission(identity, "adt.view");
  const canAdmit = hasPermission(identity, "adt.admit");

  const admissionsQuery = useQuery({
    queryKey: ["adt", "patient", patientId],
    queryFn: () => getPatientAdmissions(patientId),
    enabled: canView,
    retry: false,
  });

  if (!canView) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          You do not have permission to view admission history. Ask an administrator for `adt.view`.
        </CardContent>
      </Card>
    );
  }

  if (admissionsQuery.isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center" role="status">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (admissionsQuery.isError) {
    return (
      <Card className="border-destructive/30">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span role="alert" className="text-muted-foreground">
            {getApiErrorMessage(admissionsQuery.error, "Could not load admission history.")}
          </span>
          <Button size="sm" variant="outline" onClick={() => admissionsQuery.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const admissions = admissionsQuery.data ?? [];
  const activeAdmission = admissions.find((admission) => admission.status === "active") ?? null;

  return (
    <div className="space-y-6">
      {activeAdmission ? (
        <Card className="border-l-4 border-l-green-500">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-green-700">
              <DoorOpen className="h-5 w-5" /> Currently Admitted
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">
                {activeAdmission.admissionNumber}
              </span>
              <StatusBadge status={activeAdmission.status} />
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium capitalize text-muted-foreground">
                {activeAdmission.admissionType}
              </span>
            </div>
            <p>
              <span className="text-muted-foreground">Admitted:</span>{" "}
              {formatDate(activeAdmission.admissionDate)}
            </p>
            <p>
              <span className="text-muted-foreground">Department:</span>{" "}
              {activeAdmission.department.name}
            </p>
            <p>
              <span className="text-muted-foreground">Location:</span>{" "}
              {locatedText(activeAdmission)}
            </p>
            {activeAdmission.diagnosis && (
              <p>
                <span className="text-muted-foreground">Diagnosis:</span>{" "}
                {activeAdmission.diagnosis}
              </p>
            )}
            {activeAdmission.expectedDischargeDate && (
              <p>
                <span className="text-muted-foreground">Expected Discharge:</span>{" "}
                {formatDate(activeAdmission.expectedDischargeDate)}
              </p>
            )}
            <p>
              <span className="text-muted-foreground">Responsible staff:</span>{" "}
              {activeAdmission.admittingDoctor?.fullName ?? activeAdmission.admittedBy.fullName}
            </p>
            <div className="pt-1">
              <Button size="sm" variant="outline" onClick={() => nav("/adt")}>
                <Bed className="mr-2 h-4 w-4" /> Manage in Ward Overview
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center py-12 text-center">
            <Bed className="h-10 w-10 text-muted-foreground/50" />
            <h3 className="mt-3 text-lg font-semibold">Not Currently Admitted</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              This patient is not admitted to the hospital.
            </p>
            {canAdmit && (
              <Button className="mt-4" size="sm" onClick={() => nav(`/patients/admit?patientId=${patientId}`)}>
                <Bed className="mr-2 h-4 w-4" /> Admit Patient
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {admissions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Admission History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {admissions.map((admission) => (
              <div key={admission.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">
                    {admission.admissionNumber}
                  </span>
                  <StatusBadge status={admission.status} />
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium capitalize text-muted-foreground">
                    {admission.admissionType}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3 w-3" /> {admission.department.name}
                  </span>{" "}
                  · {locatedText(admission)}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Admitted {formatDate(admission.admissionDate)}
                  {admission.actualDischargeDate &&
                    ` · Discharged ${formatDate(admission.actualDischargeDate)}`}
                </p>
                {admission.diagnosis && (
                  <p className="mt-1 text-sm">
                    <span className="text-muted-foreground">Diagnosis:</span> {admission.diagnosis}
                  </p>
                )}
                {admission.dischargeSummary && (
                  <div className="mt-2 rounded-md bg-muted/50 p-2 text-xs">
                    <p className="font-medium text-muted-foreground">Discharge summary</p>
                    <p className="mt-0.5 whitespace-pre-wrap">{admission.dischargeSummary}</p>
                  </div>
                )}
                {admission.movements.length > 0 && (
                  <ol className="mt-2 space-y-1.5 border-t pt-2">
                    {admission.movements.map((movement) => (
                      <li key={movement.id} className="flex gap-2 text-xs text-muted-foreground">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                        <span>
                          <span className="font-medium capitalize">{movement.movementType.toLowerCase()}</span>{" "}
                          {formatDateTime(movement.occurredAt)} · {movement.performedBy.fullName}
                          {movement.movementType === "TRANSFER" &&
                            ` · ${[movement.fromRoom?.name, movement.fromBed?.bedCode]
                              .filter(Boolean)
                              .join(" ")} → ${[movement.toRoom?.name, movement.toBed?.bedCode]
                              .filter(Boolean)
                              .join(" ")}`}
                          {movement.reason && ` · ${movement.reason}`}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ── Overview Tab ──────────────────────────────────
function OverviewTab({ patient }: { patient: PatientView }) {
  void patient;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Address */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            Address
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {patient.address.street || patient.address.city || patient.address.country ? (
            <>
              {patient.address.street && <p>{patient.address.street}</p>}
              <p>
                {[patient.address.city, patient.address.state, patient.address.zipCode]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {patient.address.country && <p>{patient.address.country}</p>}
            </>
          ) : (
            <p className="text-muted-foreground">No address on file</p>
          )}
        </CardContent>
      </Card>

      {/* Emergency Contact */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            Emergency Contact
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {patient.emergencyContact.name ? (
            <>
              <p className="font-medium">{patient.emergencyContact.name}</p>
              <p className="text-muted-foreground">{patient.emergencyContact.relationship}</p>
              <p className="flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                {formatPhone(patient.emergencyContact.phone)}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">No emergency contact on file</p>
          )}
        </CardContent>
      </Card>

      {/* Allergies */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Allergies
          </CardTitle>
        </CardHeader>
        <CardContent>
          {patient.allergies.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {patient.allergies.map((allergy) => (
                <Badge key={allergy} variant="warning">
                  {allergy}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No known allergies</p>
          )}
        </CardContent>
      </Card>

      {/* Chronic Conditions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-muted-foreground" />
            Chronic Conditions
          </CardTitle>
        </CardHeader>
        <CardContent>
          {patient.chronicConditions.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {patient.chronicConditions.map((condition) => (
                <Badge key={condition} variant="destructive">
                  {condition}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No chronic conditions recorded</p>
          )}
        </CardContent>
      </Card>

      {/* Insurance */}
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-muted-foreground" />
            Insurance Information
          </CardTitle>
        </CardHeader>
        <CardContent>
          {patient.insuranceProvider ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">Provider</p>
                <p className="text-sm font-medium">{patient.insuranceProvider}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Policy Number</p>
                <p className="text-sm font-medium">{patient.insurancePolicyNumber || "—"}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No insurance information on file</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
