import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { PatientForm, type PatientFormData } from "@/components/forms/patient-form";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { getPatient, mapPatient, updatePatient } from "@/lib/api/patients";
import { getApiErrorMessage } from "@/lib/api/http";
import { toPatientInput, validatePatient } from "@/lib/validation/patients";

export default function EditPatientPage() {
  const params = useParams<{ patientId: string }>();
  const patientId = params.patientId;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState("");

  const patientQuery = useQuery({
    queryKey: ["patients", patientId],
    queryFn: () => getPatient(patientId as string),
    enabled: Boolean(patientId),
    retry: false,
  });
  const patient = patientQuery.data ? mapPatient(patientQuery.data) : undefined;

  const updateMutation = useMutation({
    mutationFn: (input: ReturnType<typeof toPatientInput>) =>
      updatePatient(patientId as string, input),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["patients"] }),
        queryClient.invalidateQueries({ queryKey: ["patients", updated.id] }),
      ]);
      toast.success("Patient updated", {
        description: "The patient record has been updated successfully.",
      });
      navigate(`/patients/${updated.id}`);
    },
    onError: (error) => {
      setFormError(getApiErrorMessage(error, "Could not update the patient."));
    },
  });

  if (!patientId) {
    navigate("/patients");
    return null;
  }

  if (patientQuery.isLoading) {
    return (
      <PageContainer>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          <span className="sr-only">Loading patient data...</span>
        </div>
      </PageContainer>
    );
  }

  if (patientQuery.isError || !patient) {
    return (
      <PageContainer>
        <PageHeader title="Patient not found" />
        <p className="text-muted-foreground">
          {getApiErrorMessage(patientQuery.error, "The patient you are looking for does not exist.")}
        </p>
        <Button className="mt-4" variant="outline" onClick={() => navigate("/patients")}>
          Back to Patients
        </Button>
      </PageContainer>
    );
  }

  const handleSubmit = async (data: PatientFormData) => {
    setFormError("");
    const errors = validatePatient(data);
    const firstError = Object.values(errors)[0];
    if (firstError) {
      setFormError(firstError);
      return;
    }
    await updateMutation.mutateAsync(toPatientInput(data)).catch(() => undefined);
  };

  return (
    <PageContainer>
      <PageHeader
        title={`Edit Patient: ${patient.firstName} ${patient.lastName}`}
        description={`Medical record ${patient.medicalRecordNumber}. Update demographics and information.`}
      />
      <PatientForm
        defaultValues={{
          firstName: patient.firstName,
          lastName: patient.lastName,
          dateOfBirth: patient.dateOfBirth,
          gender: patient.gender,
          bloodGroup: patient.bloodGroup,
          phone: patient.phone,
          email: patient.email,
          address: patient.address,
          emergencyContact: patient.emergencyContact,
          insuranceProvider: patient.insuranceProvider,
          insurancePolicyNumber: patient.insurancePolicyNumber,
          allergies: patient.allergies,
          chronicConditions: patient.chronicConditions,
        }}
        onSubmit={handleSubmit}
        onCancel={() => navigate(`/patients/${patient.id}`)}
        isSubmitting={updateMutation.isPending}
        formError={formError}
        mode="edit"
      />
    </PageContainer>
  );
}
