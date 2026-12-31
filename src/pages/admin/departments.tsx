import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/data/status-badge";
import { Loader2, Plus, Building2, Pencil } from "lucide-react";
import { motion } from "framer-motion";
import { getApiErrorMessage } from "@/lib/api/http";
import {
  createDepartment,
  listDepartments,
  updateDepartment,
  type ApiDepartment,
} from "@/lib/api/departments";
import { getCurrentIdentity, hasPermission } from "@/lib/api/users";
import {
  toDepartmentInput,
  validateDepartment,
  type DepartmentFormValues,
  type FieldErrors,
} from "@/lib/validation/departments";

const emptyForm: DepartmentFormValues = {
  code: "",
  name: "",
  description: "",
  location: "",
  phone: "",
  isActive: true,
};

export default function DepartmentsPage() {
  const queryClient = useQueryClient();

  const identityQuery = useQuery({
    queryKey: ["identity"],
    queryFn: getCurrentIdentity,
    retry: false,
  });
  const identity = identityQuery.data;
  const canView = hasPermission(identity, "departments.view");
  const canManage = hasPermission(identity, "departments.manage");

  const departmentsQuery = useQuery({
    queryKey: ["departments", { includeInactive: true }],
    queryFn: () => listDepartments({ includeInactive: true }),
    enabled: canView,
  });
  const departments = departmentsQuery.data ?? [];

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<DepartmentFormValues>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setFieldErrors({});
    setFormError("");
    setShowForm(false);
  };

  const saveMutation = useMutation({
    mutationFn: (values: DepartmentFormValues) =>
      editingId
        ? updateDepartment(editingId, toDepartmentInput(values))
        : createDepartment(toDepartmentInput(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["departments"] });
      toast.success(editingId ? "Department updated" : "Department created");
      resetForm();
    },
    onError: (error) => {
      setFormError(getApiErrorMessage(error, "Could not save the department."));
    },
  });

  function setField<K extends keyof DepartmentFormValues>(key: K, value: DepartmentFormValues[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    const errors = validateDepartment(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    saveMutation.mutate(form);
  }

  function startEdit(department: ApiDepartment) {
    setForm({
      code: department.code,
      name: department.name,
      description: department.description ?? "",
      location: department.location ?? "",
      phone: department.phone ?? "",
      isActive: department.isActive,
    });
    setEditingId(department.id);
    setFieldErrors({});
    setFormError("");
    setShowForm(true);
  }

  if (identityQuery.isLoading) {
    return (
      <PageContainer>
        <PageHeader title="Departments" description="Manage hospital departments" />
        <div className="flex min-h-[30vh] items-center justify-center" role="status">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      </PageContainer>
    );
  }

  if (identityQuery.isError || !canView) {
    return (
      <PageContainer>
        <PageHeader title="Departments" description="Manage hospital departments" />
        <Card>
          <CardContent className="space-y-4 p-6">
            <p className="text-sm text-destructive" role="alert">
              {identityQuery.isError
                ? getApiErrorMessage(identityQuery.error, "Could not load your permissions.")
                : "You do not have permission to view departments."}
            </p>
            {identityQuery.isError && (
              <Button variant="outline" onClick={() => identityQuery.refetch()}>
                Try again
              </Button>
            )}
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Departments"
        description="Manage hospital departments"
        actions={
          canManage ? (
            <Button
              onClick={() => {
                if (showForm) {
                  resetForm();
                } else {
                  setForm(emptyForm);
                  setEditingId(null);
                  setFieldErrors({});
                  setFormError("");
                  setShowForm(true);
                }
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> {showForm ? "Cancel" : "Add Department"}
            </Button>
          ) : undefined
        }
      />

      {showForm && canManage && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {editingId ? "Edit Department" : "New Department"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleSubmit}
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                noValidate
              >
                <div className="space-y-2">
                  <Label htmlFor="department-code">Code *</Label>
                  <Input
                    id="department-code"
                    value={form.code}
                    onChange={(event) => setField("code", event.target.value)}
                    placeholder="e.g. GEN"
                    aria-invalid={Boolean(fieldErrors.code)}
                  />
                  {fieldErrors.code && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.code}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="department-name">Name *</Label>
                  <Input
                    id="department-name"
                    value={form.name}
                    onChange={(event) => setField("name", event.target.value)}
                    placeholder="e.g. General Medicine"
                    aria-invalid={Boolean(fieldErrors.name)}
                  />
                  {fieldErrors.name && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="department-location">Location</Label>
                  <Input
                    id="department-location"
                    value={form.location}
                    onChange={(event) => setField("location", event.target.value)}
                    placeholder="Floor 1, East Wing"
                    aria-invalid={Boolean(fieldErrors.location)}
                  />
                  {fieldErrors.location && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.location}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="department-phone">Phone</Label>
                  <Input
                    id="department-phone"
                    value={form.phone}
                    onChange={(event) => setField("phone", event.target.value)}
                    placeholder="Extension or line"
                    aria-invalid={Boolean(fieldErrors.phone)}
                  />
                  {fieldErrors.phone && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>
                <div className="space-y-2 sm:col-span-2 lg:col-span-3">
                  <Label htmlFor="department-description">Description</Label>
                  <Input
                    id="department-description"
                    value={form.description}
                    onChange={(event) => setField("description", event.target.value)}
                    placeholder="Department description"
                    aria-invalid={Boolean(fieldErrors.description)}
                  />
                  {fieldErrors.description && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.description}
                    </p>
                  )}
                </div>
                <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
                  <Button type="submit" size="sm" disabled={saveMutation.isPending}>
                    {saveMutation.isPending ? "Saving…" : editingId ? "Update" : "Create"}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={resetForm}>
                    Cancel
                  </Button>
                </div>
                {formError && (
                  <p
                    className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive sm:col-span-2 lg:col-span-3"
                    role="alert"
                  >
                    {formError}
                  </p>
                )}
              </form>
            </CardContent>
          </Card>
        </motion.div>
      )}

      <Card>
        <CardContent className="p-0">
          {departmentsQuery.isLoading ? (
            <div className="flex justify-center py-12" role="status">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : departmentsQuery.isError ? (
            <div className="space-y-3 py-12 text-center" role="alert">
              <p className="text-sm text-destructive">
                {getApiErrorMessage(departmentsQuery.error, "Could not load departments.")}
              </p>
              <Button variant="outline" size="sm" onClick={() => departmentsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : departments.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <Building2 className="h-12 w-12 text-muted-foreground/50" />
              <h3 className="mt-4 text-lg font-semibold">No departments yet</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Add your first department to get started.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {departments.map((department) => (
                <div
                  key={department.id}
                  className="flex items-center justify-between p-4 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                      <Building2 className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-medium">{department.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Code: {department.code}
                        {department.location ? ` · ${department.location}` : ""}
                        {department.roomCount > 0 ? ` · ${department.roomCount} rooms` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={department.isActive ? "active" : "inactive"} />
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${department.name}`}
                        onClick={() => startEdit(department)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
