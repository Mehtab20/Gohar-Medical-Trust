import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { PatientForm, type PatientFormData } from "@/components/forms/patient-form";
import { createPatient } from "@/lib/api/patients";
import { getApiErrorMessage } from "@/lib/api/http";
import { toPatientInput, validatePatient } from "@/lib/validation/patients";

export default function NewPatientPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState("");

  const createMutation = useMutation({
    mutationFn: createPatient,
    onSuccess: async (patient) => {
      await queryClient.invalidateQueries({ queryKey: ["patients"] });
      toast.success("Patient registered successfully", {
        description: `${patient.firstName} ${patient.lastName} has been registered as ${patient.medicalRecordNumber}.`,
      });
      navigate(`/patients/${patient.id}`);
    },
    onError: (error) => {
      setFormError(getApiErrorMessage(error, "Could not register the patient."));
    },
  });

  const handleSubmit = async (data: PatientFormData) => {
    setFormError("");
    const errors = validatePatient(data);
    const firstError = Object.values(errors)[0];
    if (firstError) {
      setFormError(firstError);
      return;
    }
    await createMutation.mutateAsync(toPatientInput(data)).catch(() => undefined);
  };

  return (
    <PageContainer>
      <PageHeader
        title="Register New Patient"
        description="Enter patient details to create a new medical record"
      />
      <PatientForm
        onSubmit={handleSubmit}
        onCancel={() => navigate("/patients")}
        isSubmitting={createMutation.isPending}
        formError={formError}
        mode="create"
      />
    </PageContainer>
  );
}
