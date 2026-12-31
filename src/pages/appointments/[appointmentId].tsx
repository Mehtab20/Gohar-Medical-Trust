import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/data/status-badge";
import {
  ArrowLeft,
  Calendar,
  Clock,
  User,
  AlertTriangle,
  Phone,
  Mail,
  Activity,
  CheckCircle,
  XCircle,
  Loader2,
  History,
  LogIn,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api/http";
import { useIdentity } from "@/hooks/use-identity";
import {
  APPOINTMENT_PRIORITY_LABELS,
  APPOINTMENT_SOURCE_LABELS,
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_TYPE_LABELS,
  availableAppointmentActions,
  cancelAppointment,
  checkInAppointment,
  completeAppointment,
  confirmAppointment,
  getAppointment,
  getAvailableSlots,
  noShowAppointment,
  parseDateInput,
  rescheduleAppointment,
  startAppointment,
  toDateInput,
  type AppointmentActionKey,
} from "@/lib/api/appointments";

const SELECT_CLASS =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15";

const ACTION_STYLE: Record<AppointmentActionKey, string> = {
  confirm: "bg-indigo-600 hover:bg-indigo-700 text-white",
  check_in: "bg-teal-600 hover:bg-teal-700 text-white",
  start: "bg-amber-600 hover:bg-amber-700 text-white",
  complete: "bg-emerald-600 hover:bg-emerald-700 text-white",
  no_show: "bg-orange-600 hover:bg-orange-700 text-white",
  reschedule: "border border-border bg-background hover:bg-muted text-foreground",
  cancel: "border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/20",
};

function actionIcon(key: AppointmentActionKey): React.ReactNode {
  switch (key) {
    case "confirm":
      return <CheckCircle className="h-4 w-4" />;
    case "check_in":
      return <LogIn className="h-4 w-4" />;
    case "start":
      return <Play className="h-4 w-4" />;
    case "complete":
      return <CheckCircle className="h-4 w-4" />;
    case "no_show":
      return <AlertTriangle className="h-4 w-4" />;
    case "reschedule":
      return <RotateCcw className="h-4 w-4" />;
    case "cancel":
      return <XCircle className="h-4 w-4" />;
  }
}

export default function AppointmentDetailPage() {
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canViewPatients = (identity?.permissions ?? []).includes("patients.view");

  const [cancelReason, setCancelReason] = useState("");
  const [showCancel, setShowCancel] = useState(false);
  const [showReschedule, setShowReschedule] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlot, setRescheduleSlot] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [actionError, setActionError] = useState("");

  const appointmentQuery = useQuery({
    queryKey: ["appointments", "detail", appointmentId],
    queryFn: () => getAppointment(appointmentId as string),
    enabled: Boolean(appointmentId),
    retry: false,
  });

  const appointmentDoctorId = appointmentQuery.data?.doctorId;

  const slotsQuery = useQuery({
    queryKey: ["appointments", "slots", appointmentDoctorId, rescheduleDate],
    queryFn: () => getAvailableSlots(appointmentDoctorId as string, rescheduleDate),
    enabled: showReschedule && Boolean(appointmentDoctorId) && Boolean(rescheduleDate),
    retry: false,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["appointments"] }),
      queryClient.invalidateQueries({ queryKey: ["appointments", "detail", appointmentId] }),
      queryClient.invalidateQueries({ queryKey: ["appointments", "overview"] }),
    ]);
  };

  const runAction = useMutation({
    mutationFn: async (key: AppointmentActionKey) => {
      if (!appointmentId) throw new Error("Missing appointment id");
      switch (key) {
        case "confirm":
          return confirmAppointment(appointmentId);
        case "check_in":
          return checkInAppointment(appointmentId);
        case "start":
          return startAppointment(appointmentId);
        case "complete":
          return completeAppointment(appointmentId);
        case "no_show":
          return noShowAppointment(appointmentId);
        default:
          throw new Error("Unsupported action");
      }
    },
    onSuccess: async (updated) => {
      await refresh();
      setActionError("");
      toast.success(`Appointment is now ${APPOINTMENT_STATUS_LABELS[updated.status].toLowerCase()}`);
    },
    onError: (error) => {
      const message = getApiErrorMessage(error, "Could not update the appointment status.");
      setActionError(message);
      toast.error("Status update failed", { description: message });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      cancelAppointment(appointmentId as string, { reason: cancelReason.trim() || undefined }),
    onSuccess: async () => {
      await refresh();
      setShowCancel(false);
      setCancelReason("");
      setActionError("");
      toast.success("Appointment cancelled");
    },
    onError: (error) => {
      const message = getApiErrorMessage(error, "Could not cancel the appointment.");
      setActionError(message);
      toast.error("Cancel failed", { description: message });
    },
  });

  const rescheduleMutation = useMutation({
    mutationFn: () =>
      rescheduleAppointment(appointmentId as string, {
        scheduledDate: rescheduleDate,
        startTime: rescheduleSlot.split("-")[0],
        reason: rescheduleReason.trim() || undefined,
      }),
    onSuccess: async () => {
      await refresh();
      setShowReschedule(false);
      setRescheduleSlot("");
      setRescheduleReason("");
      setActionError("");
      toast.success("Appointment rescheduled");
    },
    onError: (error) => {
      const message = getApiErrorMessage(error, "Could not reschedule the appointment.");
      setActionError(message);
      toast.error("Reschedule failed", { description: message });
    },
  });

  if (!appointmentId) {
    navigate("/appointments");
    return null;
  }

  if (appointmentQuery.isLoading) {
    return (
      <PageContainer>
        <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading appointment">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </PageContainer>
    );
  }

  if (appointmentQuery.isError || !appointmentQuery.data) {
    const status = (appointmentQuery.error as { status?: number } | null)?.status;
    return (
      <PageContainer>
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4">
          <AlertTriangle className="h-12 w-12 text-muted-foreground/50" />
          <h2 className="text-lg font-semibold">
            {status === 403 ? "Permission needed" : "Appointment not found"}
          </h2>
          <p className="max-w-md text-center text-sm text-muted-foreground">
            {getApiErrorMessage(
              appointmentQuery.error,
              "This appointment does not exist or you cannot view it.",
            )}
          </p>
          <Button onClick={() => navigate("/appointments")} variant="outline">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to appointments
          </Button>
        </div>
      </PageContainer>
    );
  }

  const appointment = appointmentQuery.data;
  const actions = availableAppointmentActions(appointment.status, identity?.permissions ?? []);
  const busy = runAction.isPending || cancelMutation.isPending || rescheduleMutation.isPending;
  const todayStr = toDateInput(new Date());

  return (
    <PageContainer>
      <button
        type="button"
        onClick={() => navigate("/appointments")}
        className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to appointments
      </button>

      <Card className="overflow-hidden">
        <div
          className={`h-1.5 ${
            appointment.priority === "emergency"
              ? "bg-red-500"
              : appointment.priority === "urgent"
                ? "bg-amber-500"
                : "bg-primary"
          }`}
        />
        <CardContent className="p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold">{appointment.patient.fullName}</h1>
                <StatusBadge status={appointment.status} />
                {appointment.priority !== "routine" && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      appointment.priority === "emergency"
                        ? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                        : "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                    }`}
                  >
                    {APPOINTMENT_PRIORITY_LABELS[appointment.priority]}
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Calendar className="h-4 w-4" /> {formatDate(parseDateInput(appointment.date))}
                </span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Clock className="h-4 w-4" /> {appointment.startTime} — {appointment.endTime} ({appointment.duration}{" "}
                  min)
                </span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Activity className="h-4 w-4" /> {appointment.doctor.fullName}
                </span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  {appointment.department.name}
                </span>
              </div>
            </div>

            {actions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {actions.map((action) => (
                  <button
                    key={action.key}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (action.key === "cancel") {
                        setShowCancel((value) => !value);
                        setShowReschedule(false);
                      } else if (action.key === "reschedule") {
                        setShowReschedule((value) => !value);
                        setShowCancel(false);
                        if (!rescheduleDate) setRescheduleDate(appointment.date);
                      } else {
                        runAction.mutate(action.key);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${ACTION_STYLE[action.key]}`}
                  >
                    {actionIcon(action.key)} {action.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {showReschedule && (
            <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <RotateCcw className="h-4 w-4" /> Reschedule appointment
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="reschedule-date">New date *</Label>
                  <Input
                    id="reschedule-date"
                    type="date"
                    min={todayStr}
                    value={rescheduleDate}
                    onChange={(event) => {
                      setRescheduleDate(event.target.value);
                      setRescheduleSlot("");
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reschedule-slot">Available slot *</Label>
                  <select
                    id="reschedule-slot"
                    value={rescheduleSlot}
                    onChange={(event) => setRescheduleSlot(event.target.value)}
                    className={SELECT_CLASS}
                  >
                    <option value="">
                      {slotsQuery.isLoading
                        ? "Loading slots…"
                        : slotsQuery.isError
                          ? "Could not load slots"
                          : (slotsQuery.data ?? []).length === 0
                            ? "No free slots on this date"
                            : "Select a slot"}
                    </option>
                    {(slotsQuery.data ?? []).map((slot) => (
                      <option key={slot} value={slot}>
                        {slot.replace("-", " — ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reschedule-reason">Reason (optional)</Label>
                  <Input
                    id="reschedule-reason"
                    value={rescheduleReason}
                    onChange={(event) => setRescheduleReason(event.target.value)}
                    maxLength={500}
                    placeholder="e.g. Patient requested another day"
                  />
                </div>
              </div>
              {slotsQuery.isError && (
                <p className="mt-2 text-xs text-destructive" role="alert">
                  {getApiErrorMessage(slotsQuery.error, "Could not load available slots.")}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busy || !rescheduleDate || !rescheduleSlot}
                  onClick={() => rescheduleMutation.mutate()}
                >
                  {rescheduleMutation.isPending ? "Rescheduling…" : "Confirm reschedule"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setShowReschedule(false);
                    setRescheduleSlot("");
                    setRescheduleReason("");
                  }}
                >
                  Keep current slot
                </Button>
              </div>
            </div>
          )}

          {showCancel && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50/50 p-4 dark:border-red-900/40 dark:bg-red-950/10">
              <Label htmlFor="cancel-reason" className="text-sm font-semibold">
                Cancellation reason (optional)
              </Label>
              <Input
                id="cancel-reason"
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                maxLength={500}
                placeholder="e.g. Patient asked to cancel"
                className="mt-2"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  className="bg-red-600 hover:bg-red-700"
                  disabled={busy}
                  onClick={() => cancelMutation.mutate()}
                >
                  {cancelMutation.isPending ? "Cancelling…" : "Confirm cancel"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setShowCancel(false);
                    setCancelReason("");
                  }}
                >
                  Keep appointment
                </Button>
              </div>
            </div>
          )}

          {actionError && (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {actionError}
            </p>
          )}
          {appointment.checkedInAt && (
            <p className="mt-3 text-xs text-muted-foreground">
              Checked in at {formatDateTime(appointment.checkedInAt)}
            </p>
          )}
          {actions.length === 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {appointment.status === "completed" ||
              appointment.status === "cancelled" ||
              appointment.status === "no_show"
                ? "This appointment is closed. The record is kept for history."
                : "Your role can view this appointment but has no workflow action for its current status."}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4" /> Patient
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <p className="font-medium">{appointment.patient.fullName}</p>
              <p className="text-xs text-muted-foreground">MRN: {appointment.patient.medicalRecordNumber}</p>
              <div className="flex items-center gap-1.5 text-sm">
                <Phone className="h-3.5 w-3.5 text-muted-foreground" />{" "}
                {formatPhone(appointment.patient.phone)}
              </div>
              {appointment.patient.email && (
                <div className="flex items-center gap-1.5 text-sm">
                  <Mail className="h-3.5 w-3.5 text-muted-foreground" /> {appointment.patient.email}
                </div>
              )}
              {canViewPatients && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => navigate(`/patients/${appointment.patientId}`)}
                >
                  View patient record
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4" /> Visit details
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <Detail label="Doctor" value={appointment.doctor.fullName} />
            <Detail label="Department" value={appointment.department.name} />
            <Detail label="Type" value={APPOINTMENT_TYPE_LABELS[appointment.appointmentType]} />
            <Detail label="Booking source" value={APPOINTMENT_SOURCE_LABELS[appointment.bookingSource]} />
            <Detail label="Reason" value={appointment.reason} />
            <Detail label="Duration" value={`${appointment.duration} minutes`} />
            <Detail label="Reschedules" value={String(appointment.rescheduleCount)} />
            <Detail label="Booked by" value={appointment.createdBy?.fullName ?? "—"} />
            {appointment.updatedBy && <Detail label="Last updated by" value={appointment.updatedBy.fullName} />}
            {appointment.notes && <Detail label="Internal notes" value={appointment.notes} wide />}
            {appointment.cancellationReason && (
              <Detail label="Cancellation reason" value={appointment.cancellationReason} wide />
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4" /> Status history
            </CardTitle>
          </CardHeader>
          <CardContent>
            {appointment.logs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No status changes recorded yet.</p>
            ) : (
              <ol className="space-y-3">
                {appointment.logs.map((log) => (
                  <li key={log.id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={log.status} />
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(log.createdAt)} · by {log.changedBy.fullName}
                        </span>
                      </div>
                      {log.reason && <p className="mt-0.5 text-xs text-muted-foreground">{log.reason}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4" /> Audit events
            </CardTitle>
          </CardHeader>
          <CardContent>
            {appointment.auditEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No audit events are visible for your role, or no changes were recorded yet.
              </p>
            ) : (
              <ol className="space-y-3">
                {appointment.auditEvents.map((event) => (
                  <li key={event.id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-muted-foreground/50" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{event.action}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(event.createdAt)}
                        {event.actorEmail ? ` · ${event.actorEmail}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}

function Detail({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <span className="text-muted-foreground">{label}:</span> <span className="font-medium">{value}</span>
    </div>
  );
}
