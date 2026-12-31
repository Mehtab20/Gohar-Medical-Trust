import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { getApiErrorMessage } from "@/lib/api/http";
import {
  createStaff,
  getStaffOptions,
  type ApiEmploymentType,
  type ApiShiftType,
} from "@/lib/api/staff";

export default function NewStaffPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canManage = canUse(identity, "staff.manage");

  const [fullName, setFullName] = useState("");
  const [staffNumber, setStaffNumber] = useState("");
  const [designation, setDesignation] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [employmentType, setEmploymentType] = useState<ApiEmploymentType>("FULL_TIME");
  const [shiftPreference, setShiftPreference] = useState<ApiShiftType>("MORNING");
  const [joinDate, setJoinDate] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const optionsQuery = useQuery({ queryKey: ["staff", "options"], queryFn: getStaffOptions, enabled: canManage, retry: false });

  const mutation = useMutation({
    mutationFn: createStaff,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      toast.success("Staff profile created");
      navigate(`/staff/${created.id}`);
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not create the staff profile.");
      setError(message);
      toast.error("Save failed", { description: message });
    },
  });

  if (!canManage) {
    return (
      <PageContainer>
        <PageHeader title="New Staff" description="Create a staff profile" />
        <PermissionCard permission="staff.manage" />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="New Staff" description="Create a staff profile" />
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          mutation.mutate({
            fullName: fullName.trim(),
            staffNumber: staffNumber.trim() || undefined,
            designation: designation.trim(),
            departmentId: departmentId || undefined,
            email: email.trim() || undefined,
            phone: phone.trim() || undefined,
            employmentType,
            shiftPreference,
            joinDate: joinDate ? new Date(`${joinDate}T00:00:00.000Z`).toISOString() : undefined,
            licenseNumber: licenseNumber.trim() || undefined,
            notes: notes.trim() || undefined,
          });
        }}
      >
        <Card>
          <CardHeader><CardTitle className="text-base">Profile</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="full-name">Full name *</Label>
              <Input id="full-name" required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-number">Staff number (optional)</Label>
              <Input id="staff-number" value={staffNumber} onChange={(e) => setStaffNumber(e.target.value)} placeholder="Auto if empty" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="designation">Designation *</Label>
              <Input id="designation" required minLength={2} value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Staff Nurse" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="department">Department</Label>
              <select id="department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                <option value="">No department</option>
                {(optionsQuery.data?.departments ?? []).map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="employment">Employment type</Label>
              <select id="employment" value={employmentType} onChange={(e) => setEmploymentType(e.target.value as ApiEmploymentType)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                <option value="FULL_TIME">Full time</option>
                <option value="PART_TIME">Part time</option>
                <option value="CONTRACT">Contract</option>
                <option value="VISITING">Visiting</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="shift">Shift preference</Label>
              <select id="shift" value={shiftPreference} onChange={(e) => setShiftPreference(e.target.value as ApiShiftType)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                <option value="MORNING">Morning</option>
                <option value="EVENING">Evening</option>
                <option value="NIGHT">Night</option>
                <option value="ROTATING">Rotating</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="join-date">Join date</Label>
              <Input id="join-date" type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="license">License / registration number</Label>
              <Input id="license" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="notes">Notes</Label>
              <textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="flex min-h-[84px] w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
            </div>
          </CardContent>
        </Card>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate("/staff")}>Cancel</Button>
          <Button type="submit" disabled={fullName.trim().length < 2 || designation.trim().length < 2 || mutation.isPending}>
            {mutation.isPending ? "Saving…" : "Create Staff Profile"}
          </Button>
        </div>
      </form>
    </PageContainer>
  );
}
