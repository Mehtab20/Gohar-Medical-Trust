import { useDeferredValue, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchInput } from "@/components/data/search-input";
import {
  Loader2,
  Calendar,
  Clock,
  User,
  AlertTriangle,
  CheckCircle2,
  Stethoscope,
  ClipboardList,
  ChevronLeft,
  ChevronRight,
  Building2,
} from "lucide-react";
import { getApiErrorMessage } from "@/lib/api/http";
import { listPatients } from "@/lib/api/patients";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import {
  APPOINTMENT_PRIORITY_LABELS,
  APPOINTMENT_SOURCE_LABELS,
  APPOINTMENT_TYPE_LABELS,
  createAppointment,
  getAppointmentOptions,
  getAvailableSlots,
  toDateInput,
  validateBookingDraft,
  type ApiAppointmentPriority,
  type ApiAppointmentSource,
  type ApiAppointmentType,
  type BookingDraft,
} from "@/lib/api/appointments";

const SELECT_CLASS =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15";

const STEPS = [
  { id: 1, label: "Patient", icon: <User className="h-4 w-4" /> },
  { id: 2, label: "Doctor", icon: <Stethoscope className="h-4 w-4" /> },
  { id: 3, label: "Date & time", icon: <Clock className="h-4 w-4" /> },
  { id: 4, label: "Details", icon: <ClipboardList className="h-4 w-4" /> },
  { id: 5, label: "Review", icon: <CheckCircle2 className="h-4 w-4" /> },
];

export default function NewAppointmentPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canCreate = canUse(identity, "appointments.create");
  const canViewPatients = canUse(identity, "patients.view");

  const todayStr = toDateInput(new Date());
  const [step, setStep] = useState(1);
  const [patientSearch, setPatientSearch] = useState("");
  const deferredSearch = useDeferredValue(patientSearch);
  const [patientName, setPatientName] = useState("");

  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [appointmentType, setAppointmentType] = useState<ApiAppointmentType>("CHECKUP");
  const [priority, setPriority] = useState<ApiAppointmentPriority>("ROUTINE");
  const [bookingSource, setBookingSource] = useState<ApiAppointmentSource>("RECEPTION");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState("");
  const [touched, setTouched] = useState(false);

  const draft: BookingDraft = {
    patientId: selectedPatientId,
    departmentId: selectedDepartmentId,
    doctorId: selectedDoctorId,
    scheduledDate: selectedDate,
    startTime: selectedSlot.split("-")[0] ?? "",
    appointmentType,
    priority,
    bookingSource,
    reason,
  };
  const errors = validateBookingDraft(draft, todayStr);
  const errorList = Object.values(errors);

  const patientsQuery = useQuery({
    queryKey: ["patients", "search", deferredSearch.trim()],
    queryFn: () => listPatients({ search: deferredSearch.trim() || undefined, page: 1, pageSize: 20 }),
    enabled: canCreate && canViewPatients && step === 1,
    retry: false,
  });

  const optionsQuery = useQuery({
    queryKey: ["appointments", "options"],
    queryFn: getAppointmentOptions,
    enabled: canCreate,
    retry: false,
  });

  const availableSlotsQuery = useQuery({
    queryKey: ["appointments", "slots", selectedDoctorId, selectedDate],
    queryFn: () => getAvailableSlots(selectedDoctorId, selectedDate),
    enabled: canCreate && Boolean(selectedDoctorId) && Boolean(selectedDate),
    retry: false,
  });

  const createMutation = useMutation({
    mutationFn: createAppointment,
    onSuccess: (created) => {
      toast.success("Appointment booked", {
        description: `${created.patient.fullName} with ${created.doctor.fullName} at ${created.startTime}`,
      });
      navigate(`/appointments/${created.id}`);
    },
    onError: (error) => {
      const message = getApiErrorMessage(error, "Could not book the appointment.");
      setFormError(message);
      toast.error("Booking failed", { description: message });
    },
  });

  const doctors = optionsQuery.data?.doctors ?? [];
  const departments = optionsQuery.data?.departments ?? [];
  const patients = patientsQuery.data?.items ?? [];

  const matchingDoctors = useMemo(
    () =>
      selectedDepartmentId
        ? doctors.filter((doctor) => !doctor.departmentId || doctor.departmentId === selectedDepartmentId)
        : doctors,
    [doctors, selectedDepartmentId],
  );

  const stepErrors = (stepId: number): string[] => {
    switch (stepId) {
      case 1:
        return errors.patientId ? [errors.patientId] : [];
      case 2:
        return [errors.departmentId, errors.doctorId].filter(Boolean) as string[];
      case 3:
        return [errors.scheduledDate, errors.startTime].filter(Boolean) as string[];
      case 4:
        return errors.reason ? [errors.reason] : [];
      default:
        return errorList;
    }
  };

  const goNext = () => {
    setTouched(true);
    if (stepErrors(step).length > 0) return;
    setTouched(false);
    setStep((value) => Math.min(STEPS.length, value + 1));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setFormError("");
    if (errorList.length > 0 || step !== STEPS.length) return;
    createMutation.mutate({
      patientId: selectedPatientId,
      doctorId: selectedDoctorId,
      departmentId: selectedDepartmentId,
      appointmentType,
      priority,
      bookingSource,
      scheduledDate: selectedDate,
      startTime: draft.startTime,
      reason: reason.trim(),
      notes: notes.trim() || undefined,
    });
  };

  if (!canCreate) {
    return (
      <PageContainer>
        <PageHeader title="Book appointment" description="Schedule a new patient appointment" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            You do not have permission to book appointments. Ask an administrator for
            `appointments.create`.
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  const selectedPatient = patients.find((item) => item.id === selectedPatientId);
  const selectedDoctor = doctors.find((item) => item.id === selectedDoctorId);
  const selectedDepartment = departments.find((item) => item.id === selectedDepartmentId);
  const visibleErrors = touched || step === STEPS.length ? stepErrors(step) : [];

  return (
    <PageContainer>
      <PageHeader
        title="Book appointment"
        description="Choose a patient, doctor and a free slot from the doctor's schedule"
        actions={
          <Button variant="outline" onClick={() => navigate("/appointments")}>
            <ChevronLeft className="mr-1 h-4 w-4" /> Back to appointments
          </Button>
        }
      />

      <ol className="mb-6 flex flex-wrap items-center gap-2" aria-label="Booking steps">
        {STEPS.map((item) => {
          const active = step === item.id;
          const done = step > item.id;
          return (
            <li key={item.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(item.id)}
                aria-current={active ? "step" : undefined}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : done
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {done ? <CheckCircle2 className="h-4 w-4" /> : item.icon}
                <span>
                  {item.id}. {item.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <form onSubmit={handleSubmit} className="space-y-6">
        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <User className="h-5 w-5" /> Select patient
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <SearchInput
                value={patientSearch}
                onChange={setPatientSearch}
                placeholder="Search patients by name, MRN or phone..."
              />
              {!canViewPatients ? (
                <p className="text-sm text-muted-foreground">You need `patients.view` to search patients.</p>
              ) : patientsQuery.isLoading ? (
                <div className="flex justify-center py-6" role="status" aria-label="Loading patients">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : patientsQuery.isError ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span role="alert" className="text-muted-foreground">
                    {getApiErrorMessage(patientsQuery.error, "Could not search patients.")}
                  </span>
                  <Button size="sm" variant="outline" onClick={() => patientsQuery.refetch()}>
                    Try again
                  </Button>
                </div>
              ) : patients.length > 0 ? (
                <div className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">
                  {patients.map((patient) => {
                    const selected = selectedPatientId === patient.id;
                    return (
                      <button
                        key={patient.id}
                        type="button"
                        onClick={() => {
                          setSelectedPatientId(patient.id);
                          setPatientName(`${patient.firstName} ${patient.lastName}`);
                          setTouched(false);
                        }}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                          selected ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted"
                        }`}
                      >
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                          <User className="h-5 w-5 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {patient.firstName} {patient.lastName}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {patient.medicalRecordNumber} · {patient.phone} · {patient.status}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {patientSearch.trim()
                    ? "No patients found. Register a new patient first."
                    : "Type to search for patients."}
                </p>
              )}
              {selectedPatientId && (
                <p className="text-xs text-primary">
                  Selected patient:{" "}
                  {selectedPatient
                    ? `${selectedPatient.firstName} ${selectedPatient.lastName} (${selectedPatient.medicalRecordNumber})`
                    : patientName}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {step === 2 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Building2 className="h-5 w-5" /> Department and doctor
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {optionsQuery.isError && (
                <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2">
                  <span role="alert" className="text-destructive">
                    {getApiErrorMessage(optionsQuery.error, "Could not load doctors and departments.")}
                  </span>
                  <Button size="sm" variant="outline" onClick={() => optionsQuery.refetch()}>
                    Try again
                  </Button>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="appointment-department">Department *</Label>
                <select
                  id="appointment-department"
                  value={selectedDepartmentId}
                  onChange={(event) => {
                    const value = event.target.value;
                    setSelectedDepartmentId(value);
                    const current = doctors.find((doctor) => doctor.id === selectedDoctorId);
                    if (current?.departmentId && current.departmentId !== value) {
                      setSelectedDoctorId("");
                      setSelectedSlot("");
                    }
                  }}
                  className={SELECT_CLASS}
                >
                  <option value="">{optionsQuery.isLoading ? "Loading departments…" : "Select department"}</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="appointment-doctor">Doctor *</Label>
                <select
                  id="appointment-doctor"
                  value={selectedDoctorId}
                  onChange={(event) => {
                    setSelectedDoctorId(event.target.value);
                    setSelectedSlot("");
                  }}
                  className={SELECT_CLASS}
                >
                  <option value="">{optionsQuery.isLoading ? "Loading doctors…" : "Select doctor"}</option>
                  {matchingDoctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      {doctor.fullName}
                      {doctor.departmentName ? ` · ${doctor.departmentName}` : ""}
                    </option>
                  ))}
                </select>
                {selectedDepartmentId && matchingDoctors.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    No doctor is linked to this department. Choose another department or select any department.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Calendar className="h-5 w-5" /> Date and time
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-xs space-y-2">
                <Label htmlFor="appointment-date">Date *</Label>
                <Input
                  id="appointment-date"
                  type="date"
                  min={todayStr}
                  value={selectedDate}
                  onChange={(event) => {
                    setSelectedDate(event.target.value);
                    setSelectedSlot("");
                  }}
                />
              </div>
              {!selectedDoctorId ? (
                <p className="text-sm text-muted-foreground">Select a doctor first to see free slots.</p>
              ) : availableSlotsQuery.isLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading available slots…
                </div>
              ) : availableSlotsQuery.isError ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span role="alert" className="text-muted-foreground">
                    {getApiErrorMessage(availableSlotsQuery.error, "Could not load time slots.")}
                  </span>
                  <Button size="sm" variant="outline" onClick={() => availableSlotsQuery.refetch()}>
                    Try again
                  </Button>
                </div>
              ) : (availableSlotsQuery.data ?? []).length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                  <AlertTriangle className="h-4 w-4" /> No free slots for this date. The doctor may not work on this
                  day, may be on leave, or the day may be fully booked. Try another date.
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Slots come from {selectedDoctor?.fullName ?? "the doctor"}&apos;s configured schedule.
                  </p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
                    {(availableSlotsQuery.data ?? []).map((slot) => {
                      const [start, end] = slot.split("-");
                      const isSelected = selectedSlot === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedSlot(slot);
                            setTouched(false);
                          }}
                          className={`rounded-lg border px-2 py-2 text-center text-xs transition-all ${
                            isSelected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "hover:border-primary/50 hover:bg-muted"
                          }`}
                        >
                          <span className="block font-semibold tabular-nums">{start}</span>
                          <span className="block text-[10px] opacity-70 tabular-nums">until {end}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {step === 4 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ClipboardList className="h-5 w-5" /> Visit details
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="appointment-type">Appointment type</Label>
                <select
                  id="appointment-type"
                  value={appointmentType}
                  onChange={(event) => setAppointmentType(event.target.value as ApiAppointmentType)}
                  className={SELECT_CLASS}
                >
                  {(Object.keys(APPOINTMENT_TYPE_LABELS) as (keyof typeof APPOINTMENT_TYPE_LABELS)[]).map((key) => (
                    <option key={key} value={key.toUpperCase()}>
                      {APPOINTMENT_TYPE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="appointment-source">Booking source</Label>
                <select
                  id="appointment-source"
                  value={bookingSource}
                  onChange={(event) => setBookingSource(event.target.value as ApiAppointmentSource)}
                  className={SELECT_CLASS}
                >
                  {(Object.keys(APPOINTMENT_SOURCE_LABELS) as (keyof typeof APPOINTMENT_SOURCE_LABELS)[]).map((key) => (
                    <option key={key} value={key.toUpperCase()}>
                      {APPOINTMENT_SOURCE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="appointment-priority">Priority</Label>
                <select
                  id="appointment-priority"
                  value={priority}
                  onChange={(event) => setPriority(event.target.value as ApiAppointmentPriority)}
                  className={SELECT_CLASS}
                >
                  {(Object.keys(APPOINTMENT_PRIORITY_LABELS) as (keyof typeof APPOINTMENT_PRIORITY_LABELS)[]).map(
                    (key) => (
                      <option key={key} value={key.toUpperCase()}>
                        {APPOINTMENT_PRIORITY_LABELS[key]}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="appointment-reason">Reason for visit *</Label>
                <Input
                  id="appointment-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  maxLength={500}
                  placeholder="e.g. Follow-up checkup, persistent headache"
                  aria-invalid={Boolean(errors.reason)}
                />
                {errors.reason && <p className="text-xs text-destructive">{errors.reason}</p>}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="appointment-notes">Internal notes (optional)</Label>
                <textarea
                  id="appointment-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Notes for staff only"
                  rows={3}
                  maxLength={2000}
                  className="flex w-full rounded-lg border border-input bg-background px-3.5 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                />
              </div>
            </CardContent>
          </Card>
        )}

        {step === 5 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <CheckCircle2 className="h-5 w-5" /> Review booking
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2">
                <ReviewItem label="Patient" value={selectedPatientName(selectedPatient, patientName)} />
                <ReviewItem label="Department" value={selectedDepartment?.name ?? "—"} />
                <ReviewItem label="Doctor" value={selectedDoctor?.fullName ?? "—"} />
                <ReviewItem label="Date" value={selectedDate || "—"} />
                <ReviewItem label="Time" value={selectedSlot || "—"} />
                <ReviewItem label="Type" value={APPOINTMENT_TYPE_LABELS[appointmentType.toLowerCase() as keyof typeof APPOINTMENT_TYPE_LABELS]} />
                <ReviewItem label="Priority" value={APPOINTMENT_PRIORITY_LABELS[priority.toLowerCase() as keyof typeof APPOINTMENT_PRIORITY_LABELS]} />
                <ReviewItem label="Source" value={APPOINTMENT_SOURCE_LABELS[bookingSource.toLowerCase() as keyof typeof APPOINTMENT_SOURCE_LABELS]} />
                <ReviewItem label="Reason" value={reason.trim() || "—"} />
                {notes.trim() && <ReviewItem label="Internal notes" value={notes.trim()} />}
              </dl>
              {errorList.length > 0 && (
                <ul className="mt-4 list-inside list-disc space-y-1 text-sm text-destructive" role="alert">
                  {errorList.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
              <p className="mt-4 text-xs text-muted-foreground">
                The appointment starts as <strong>Pending confirmation</strong>. The assigned doctor receives an
                in-app notification.
              </p>
            </CardContent>
          </Card>
        )}

        {visibleErrors.length > 0 && (
          <ul className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
            {visibleErrors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
        {formError && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
            {formError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => (step === 1 ? navigate("/appointments") : setStep((value) => value - 1))}
          >
            <ChevronLeft className="mr-1 h-4 w-4" /> {step === 1 ? "Cancel" : "Back"}
          </Button>
          {step < STEPS.length ? (
            <Button type="button" onClick={goNext}>
              Next <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          ) : (
            <Button type="submit" disabled={errorList.length > 0 || createMutation.isPending}>
              {createMutation.isPending ? "Booking…" : "Book appointment"}
            </Button>
          )}
        </div>
      </form>
    </PageContainer>
  );
}

function selectedPatientName(
  patient: { firstName: string; lastName: string; medicalRecordNumber: string } | undefined,
  fallback: string,
): string {
  if (patient) return `${patient.firstName} ${patient.lastName} (${patient.medicalRecordNumber})`;
  return fallback || "—";
}

function ReviewItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{value}</dd>
    </div>
  );
}
