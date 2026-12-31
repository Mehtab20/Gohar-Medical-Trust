import { useDeferredValue, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchInput } from "@/components/data/search-input";
import { getApiErrorMessage } from "@/lib/api/http";
import { getPatient, listPatients } from "@/lib/api/patients";
import { listDepartments } from "@/lib/api/departments";
import { admitPatient, getAvailableBeds } from "@/lib/api/adt";
import { hasPermission } from "@/lib/api/users";
import { useIdentity } from "@/hooks/use-identity";
import { Loader2, Bed, User, Building2, AlertTriangle } from "lucide-react";

export default function AdmitPatientPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const [searchParams] = useSearchParams();
  const canAdmit = hasPermission(identity, "adt.admit");

  const [patientSearch, setPatientSearch] = useState("");
  const deferredSearch = useDeferredValue(patientSearch);
  const [selectedPatientId, setSelectedPatientId] = useState(searchParams.get("patientId") ?? "");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [selectedBedId, setSelectedBedId] = useState("");
  const [admissionType, setAdmissionType] = useState<"INPATIENT" | "OUTPATIENT">("INPATIENT");
  const [diagnosis, setDiagnosis] = useState("");
  const [notes, setNotes] = useState("");
  const [expectedStay, setExpectedStay] = useState("3");
  const [error, setError] = useState("");

  const preselectedPatientId = searchParams.get("patientId");

  const preselectedPatientQuery = useQuery({
    queryKey: ["patients", preselectedPatientId],
    queryFn: () => getPatient(preselectedPatientId as string),
    enabled: canAdmit && Boolean(preselectedPatientId),
    retry: false,
  });

  const patientsQuery = useQuery({
    queryKey: ["patients", "search", deferredSearch.trim()],
    queryFn: () =>
      listPatients({
        search: deferredSearch.trim() || undefined,
        status: "ACTIVE",
        pageSize: 20,
      }),
    enabled: canAdmit,
    retry: false,
  });

  const departmentsQuery = useQuery({
    queryKey: ["departments", "active"],
    queryFn: () => listDepartments(),
    enabled: canAdmit,
    retry: false,
  });
  const departments = (departmentsQuery.data ?? []).filter((department) => department.isActive);

  const availableBedsQuery = useQuery({
    queryKey: ["adt", "available-beds", selectedDepartmentId],
    queryFn: () => getAvailableBeds({ departmentId: selectedDepartmentId || undefined }),
    enabled: canAdmit && admissionType === "INPATIENT",
    retry: false,
  });

  const listItems = patientsQuery.data?.items ?? [];
  const selectedFromList = listItems.find((patient) => patient.id === selectedPatientId);
  const selectedFromPreselect = preselectedPatientQuery.data;
  const selectedPatient = selectedFromList ?? (selectedFromPreselect?.id === selectedPatientId ? selectedFromPreselect : undefined);

  useEffect(() => {
    if (selectedBedId && !(availableBedsQuery.data ?? []).some((bed) => bed.id === selectedBedId)) {
      setSelectedBedId("");
    }
  }, [availableBedsQuery.data, selectedBedId]);

  const admitMutation = useMutation({
    mutationFn: admitPatient,
    onSuccess: async (admission) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["adt"] }),
        queryClient.invalidateQueries({ queryKey: ["patients"] }),
      ]);
      toast.success("Patient admitted", {
        description: `${admission.patient.fullName} · ${admission.admissionNumber}`,
      });
      navigate("/adt");
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Failed to admit patient");
      setError(message);
      toast.error("Admission failed", { description: message });
    },
  });

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!selectedPatientId) {
      setError("Select a patient first.");
      return;
    }
    if (!selectedDepartmentId) {
      setError("Select a department.");
      return;
    }
    if (admissionType === "INPATIENT" && !selectedBedId) {
      setError("Select a bed for an inpatient admission.");
      return;
    }

    const selectedBed = (availableBedsQuery.data ?? []).find((bed) => bed.id === selectedBedId);
    const days = Math.max(1, Math.min(90, Number.parseInt(expectedStay, 10) || 3));
    const expectedDischargeDate =
      admissionType === "INPATIENT"
        ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
        : undefined;

    admitMutation.mutate({
      patientId: selectedPatientId,
      departmentId: selectedDepartmentId,
      admissionType,
      roomId: admissionType === "INPATIENT" ? selectedBed?.roomId : undefined,
      bedId: admissionType === "INPATIENT" ? selectedBedId : undefined,
      diagnosis: diagnosis.trim() || undefined,
      notes: notes.trim() || undefined,
      expectedDischargeDate,
    });
  }

  if (!canAdmit) {
    return (
      <PageContainer>
        <PageHeader title="Admit Patient" description="Assign a bed and admit a patient" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            You do not have permission to admit patients. Ask an administrator for `adt.admit`.
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  const canSubmit =
    Boolean(selectedPatientId) &&
    Boolean(selectedDepartmentId) &&
    (admissionType === "OUTPATIENT" || Boolean(selectedBedId));

  const beds = availableBedsQuery.data ?? [];

  return (
    <PageContainer>
      <PageHeader title="Admit Patient" description="Assign a bed and admit a patient" />

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <User className="h-5 w-5" /> Select Patient
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <SearchInput
              value={patientSearch}
              onChange={setPatientSearch}
              placeholder="Search patients by name, MRN, or phone..."
            />
            {selectedPatient && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                <p className="font-medium">
                  Selected: {selectedPatient.firstName} {selectedPatient.lastName}
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedPatient.medicalRecordNumber} · {selectedPatient.phone}
                </p>
              </div>
            )}
            {patientsQuery.isLoading ? (
              <div className="flex justify-center py-4" role="status">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : patientsQuery.isError ? (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span role="alert" className="text-muted-foreground">
                  {getApiErrorMessage(patientsQuery.error, "Could not load patients.")}
                </span>
                <Button size="sm" variant="outline" type="button" onClick={() => patientsQuery.refetch()}>
                  Try again
                </Button>
              </div>
            ) : listItems.length > 0 ? (
              <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
                {listItems.map((patient) => (
                  <button
                    key={patient.id}
                    type="button"
                    onClick={() => {
                      setSelectedPatientId(patient.id);
                      setPatientSearch(`${patient.firstName} ${patient.lastName}`);
                      setError("");
                    }}
                    className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-all ${
                      selectedPatientId === patient.id ? "border-primary bg-primary/5" : "hover:bg-muted"
                    }`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <User className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {patient.firstName} {patient.lastName}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {patient.medicalRecordNumber} · {patient.phone}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {deferredSearch.trim()
                  ? "No active patients found. Register the patient first."
                  : "No active patients yet."}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building2 className="h-5 w-5" /> Admission Details
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="admission-type">Admission type</Label>
              <select
                id="admission-type"
                value={admissionType}
                onChange={(event) => {
                  setAdmissionType(event.target.value as "INPATIENT" | "OUTPATIENT");
                  setSelectedBedId("");
                  setError("");
                }}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
              >
                <option value="INPATIENT">Inpatient (needs a bed)</option>
                <option value="OUTPATIENT">Outpatient (no bed)</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="admission-department">Department *</Label>
              <select
                id="admission-department"
                value={selectedDepartmentId}
                onChange={(event) => {
                  setSelectedDepartmentId(event.target.value);
                  setSelectedBedId("");
                  setError("");
                }}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
              >
                <option value="">Select department</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
              {departmentsQuery.isError && (
                <p className="text-xs text-destructive" role="alert">
                  {getApiErrorMessage(departmentsQuery.error, "Could not load departments.")}
                </p>
              )}
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="admission-diagnosis">Diagnosis / Reason for Admission</Label>
              <Input
                id="admission-diagnosis"
                value={diagnosis}
                onChange={(event) => setDiagnosis(event.target.value)}
                placeholder="e.g. Pneumonia, Fractured leg"
                maxLength={2000}
              />
            </div>
            {admissionType === "INPATIENT" && (
              <div className="space-y-2">
                <Label htmlFor="expected-stay">Expected Stay (days)</Label>
                <Input
                  id="expected-stay"
                  type="number"
                  value={expectedStay}
                  onChange={(event) => setExpectedStay(event.target.value)}
                  min={1}
                  max={90}
                />
              </div>
            )}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="admission-notes">Notes (optional)</Label>
              <Input
                id="admission-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Additional admission notes"
                maxLength={4000}
              />
            </div>
          </CardContent>
        </Card>

        {admissionType === "INPATIENT" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Bed className="h-5 w-5" /> Select Bed
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!selectedDepartmentId && (
                <p className="mb-3 text-sm text-muted-foreground">
                  Choose a department first to see its free beds.
                </p>
              )}
              {availableBedsQuery.isLoading ? (
                <div className="flex justify-center py-4" role="status">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : availableBedsQuery.isError ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span role="alert" className="text-muted-foreground">
                    {getApiErrorMessage(availableBedsQuery.error, "Could not load free beds.")}
                  </span>
                  <Button size="sm" variant="outline" type="button" onClick={() => availableBedsQuery.refetch()}>
                    Try again
                  </Button>
                </div>
              ) : beds.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  {selectedDepartmentId
                    ? "No available beds in this department. Add rooms or free a bed first."
                    : "No available beds in the hospital right now."}
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {beds.map((bed) => (
                    <button
                      key={bed.id}
                      type="button"
                      onClick={() => {
                        setSelectedBedId(bed.id);
                        setError("");
                      }}
                      className={`rounded-lg border p-4 text-left transition-all ${
                        selectedBedId === bed.id
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "hover:border-primary/50 hover:bg-muted"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold">
                          {bed.bedCode} · {bed.roomName}
                        </p>
                        <span className="text-xs capitalize text-muted-foreground">
                          {bed.roomType.replace(/_/g, " ")}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Building2 className="h-3 w-3" /> {bed.departmentName}
                        </span>
                        {bed.floor && (
                          <>
                            <span>·</span>
                            <span>Floor {bed.floor}</span>
                          </>
                        )}
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-green-500"
                            style={{
                              width: `${
                                bed.capacity > 0
                                  ? ((bed.capacity - bed.occupiedBeds) / bed.capacity) * 100
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {Math.max(0, bed.capacity - bed.occupiedBeds)} free
                        </span>
                      </div>
                      {Number(bed.ratePerDay) > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          ₨{Number(bed.ratePerDay).toLocaleString()}/day
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span role="alert">{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => navigate("/adt")}>
            Cancel
          </Button>
          <Button type="submit" disabled={!canSubmit || admitMutation.isPending}>
            <Bed className="mr-2 h-4 w-4" />
            {admitMutation.isPending ? "Admitting…" : "Admit Patient"}
          </Button>
        </div>
      </form>
    </PageContainer>
  );
}
