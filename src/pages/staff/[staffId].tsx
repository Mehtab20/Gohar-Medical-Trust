import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/data/status-badge";
import { ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDate } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api/http";
import { ArrowLeft, UserCog } from "lucide-react";
import {
  getStaff,
  getStaffOptions,
  updateStaff,
  type ApiEmploymentType,
  type ApiShiftType,
  type ApiStaffStatus,
} from "@/lib/api/staff";

export default function StaffDetailPage() {
  const { staffId } = useParams<{ staffId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canView = canUse(identity, "staff.view");
  const canManage = canUse(identity, "staff.manage");

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState("");
  const [designation, setDesignation] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [employmentType, setEmploymentType] = useState<ApiEmploymentType>("FULL_TIME");
  const [shiftPreference, setShiftPreference] = useState<ApiShiftType>("MORNING");
  const [status, setStatus] = useState<ApiStaffStatus>("ACTIVE");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: ["staff", "detail", staffId],
    queryFn: () => getStaff(staffId as string),
    enabled: canView && Boolean(staffId),
    retry: false,
  });
  const optionsQuery = useQuery({ queryKey: ["staff", "options"], queryFn: getStaffOptions, enabled: canManage, retry: false });

  useEffect(() => {
    if (query.data && !editing) {
      const row = query.data;
      setFullName(row.fullName);
      setDesignation(row.designation);
      setDepartmentId(row.departmentId ?? "");
      setEmail(row.email ?? "");
      setPhone(row.phone ?? "");
      setEmploymentType(row.employmentType);
      setShiftPreference(row.shiftPreference);
      setStatus(row.status);
      setLicenseNumber(row.licenseNumber ?? "");
      setNotes(row.notes ?? "");
    }
  }, [query.data, editing]);

  const mutation = useMutation({
    mutationFn: () =>
      updateStaff(staffId as string, {
        fullName: fullName.trim(),
        designation: designation.trim(),
        departmentId: departmentId || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        employmentType,
        shiftPreference,
        status,
        licenseNumber: licenseNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
      setEditing(false);
      setError("");
      toast.success("Staff profile updated");
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not update the profile.");
      setError(message);
      toast.error("Update failed", { description: message });
    },
  });

  if (!canView) return <PageContainer><PermissionCard permission="staff.view" /></PageContainer>;
  if (query.isLoading) return <PageContainer><LoadingBlock /></PageContainer>;
  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorBlock error={query.error} onRetry={() => query.refetch()} fallback="Staff profile not found." />
        <Button className="mt-3" variant="outline" onClick={() => navigate("/staff")}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
      </PageContainer>
    );
  }
  const member = query.data;

  return (
    <PageContainer>
      <button onClick={() => navigate("/staff")} className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to Staff
      </button>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            <UserCog className="h-5 w-5 text-primary" /> {member.fullName}
            <StatusBadge status={member.status.toLowerCase()} />
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {member.staffNumber} · {member.designation} · {member.department?.name ?? "No department"}
          </p>
        </CardHeader>
        <CardContent>
          {!editing ? (
            <div className="space-y-2 text-sm">
              <p><span className="text-muted-foreground">Email:</span> {member.email ?? "—"}</p>
              <p><span className="text-muted-foreground">Phone:</span> {member.phone ?? "—"}</p>
              <p><span className="text-muted-foreground">Employment:</span> {member.employmentType.replace(/_/g, " ").toLowerCase()}</p>
              <p><span className="text-muted-foreground">Shift preference:</span> {member.shiftPreference.toLowerCase()}</p>
              <p><span className="text-muted-foreground">Join date:</span> {formatDate(member.joinDate)}</p>
              <p><span className="text-muted-foreground">License number:</span> {member.licenseNumber ?? "—"}</p>
              {member.notes && <p><span className="text-muted-foreground">Notes:</span> {member.notes}</p>}
              {canManage && (
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit profile</Button>
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="e-name" className="text-xs font-medium">Full name *</label>
                <input id="e-name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="e-designation" className="text-xs font-medium">Designation *</label>
                <input id="e-designation" value={designation} onChange={(e) => setDesignation(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="e-dept" className="text-xs font-medium">Department</label>
                <select id="e-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="">No department</option>
                  {(optionsQuery.data?.departments ?? []).map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="e-status" className="text-xs font-medium">Status</label>
                <select id="e-status" value={status} onChange={(e) => setStatus(e.target.value as ApiStaffStatus)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="ACTIVE">Active</option>
                  <option value="ON_LEAVE">On leave</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="e-email" className="text-xs font-medium">Email</label>
                <input id="e-email" value={email} onChange={(e) => setEmail(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="e-phone" className="text-xs font-medium">Phone</label>
                <input id="e-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="e-employment" className="text-xs font-medium">Employment type</label>
                <select id="e-employment" value={employmentType} onChange={(e) => setEmploymentType(e.target.value as ApiEmploymentType)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="FULL_TIME">Full time</option>
                  <option value="PART_TIME">Part time</option>
                  <option value="CONTRACT">Contract</option>
                  <option value="VISITING">Visiting</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="e-shift" className="text-xs font-medium">Shift preference</label>
                <select id="e-shift" value={shiftPreference} onChange={(e) => setShiftPreference(e.target.value as ApiShiftType)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="MORNING">Morning</option>
                  <option value="EVENING">Evening</option>
                  <option value="NIGHT">Night</option>
                  <option value="ROTATING">Rotating</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="e-license" className="text-xs font-medium">License number</label>
                <input id="e-license" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="e-notes" className="text-xs font-medium">Notes</label>
                <textarea id="e-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              {error && <p className="text-sm text-destructive sm:col-span-2" role="alert">{error}</p>}
              <div className="flex gap-2 sm:col-span-2">
                <Button size="sm" disabled={mutation.isPending || fullName.trim().length < 2 || designation.trim().length < 2} onClick={() => mutation.mutate()}>
                  {mutation.isPending ? "Saving…" : "Save changes"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
