import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/data/status-badge";
import { ErrorBlock, LoadingBlock, PermissionCard } from "@/components/data/app-states";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { formatDate } from "@/lib/utils";
import { getApiErrorMessage } from "@/lib/api/http";
import { getStaffOptions } from "@/lib/api/staff";
import {
  createLeave,
  createSchedule,
  deleteSchedule,
  listLeaves,
  listSchedules,
  updateLeaveStatus,
  type ApiShiftType,
} from "@/lib/api/hr";
import { toDateInput } from "@/lib/api/appointments";

export default function HrPage() {
  const identity = useIdentity();
  const queryClient = useQueryClient();
  const canView = canUse(identity, "hr.view");
  const canManage = canUse(identity, "hr.manage");

  const today = new Date();
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);
  const weekAhead = new Date(today);
  weekAhead.setDate(weekAhead.getDate() + 21);
  const [from, setFrom] = useState(toDateInput(weekAgo));
  const [to, setTo] = useState(toDateInput(weekAhead));

  const [shiftStaffId, setShiftStaffId] = useState("");
  const [shiftDate, setShiftDate] = useState(toDateInput(today));
  const [shift, setShift] = useState<ApiShiftType>("MORNING");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("16:00");

  const [leaveStaffId, setLeaveStaffId] = useState("");
  const [leaveType, setLeaveType] = useState("Annual leave");
  const [leaveStart, setLeaveStart] = useState(toDateInput(today));
  const [leaveEnd, setLeaveEnd] = useState(toDateInput(today));
  const [leaveReason, setLeaveReason] = useState("");
  const [error, setError] = useState("");

  const optionsQuery = useQuery({ queryKey: ["staff", "options"], queryFn: getStaffOptions, enabled: canView, retry: false });
  const schedulesQuery = useQuery({
    queryKey: ["hr", "schedules", from, to],
    queryFn: () => listSchedules({ from, to }),
    enabled: canView,
    retry: false,
  });
  const leavesQuery = useQuery({
    queryKey: ["hr", "leaves"],
    queryFn: () => listLeaves(),
    enabled: canView,
    retry: false,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["hr"] });
  };
  const onError = (err: unknown) => {
    const message = getApiErrorMessage(err, "The action failed.");
    setError(message);
    toast.error("Action failed", { description: message });
  };

  const scheduleMutation = useMutation({
    mutationFn: () => createSchedule({ staffId: shiftStaffId, shiftDate, shift, startTime, endTime }),
    onSuccess: () => { invalidate(); setError(""); toast.success("Shift added to rota"); },
    onError,
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSchedule(id),
    onSuccess: () => { invalidate(); toast.success("Shift removed"); },
    onError,
  });
  const leaveMutation = useMutation({
    mutationFn: () => createLeave({ staffId: leaveStaffId, leaveType: leaveType.trim(), startDate: leaveStart, endDate: leaveEnd, reason: leaveReason.trim() || undefined }),
    onSuccess: () => { invalidate(); setError(""); setLeaveReason(""); toast.success("Leave request created"); },
    onError,
  });
  const leaveDecision = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" }) => updateLeaveStatus(id, status),
    onSuccess: () => { invalidate(); toast.success("Leave request updated"); },
    onError,
  });

  const staffOptions = useMemo(() => optionsQuery.data?.staff ?? [], [optionsQuery.data]);
  const schedules = schedulesQuery.data ?? [];
  const leaves = leavesQuery.data ?? [];

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="HR" description="Rota, shifts and leave" />
        <PermissionCard permission="hr.view" />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="HR" description="Rota, shifts and leave" />

      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <label htmlFor="hr-from" className="text-xs font-medium">From</label>
          <input id="hr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
        </div>
        <div className="space-y-1">
          <label htmlFor="hr-to" className="text-xs font-medium">To</label>
          <input id="hr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="flex h-10 rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
        </div>
      </div>

      {canManage && (
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Add shift</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="shift-staff" className="text-xs font-medium">Staff *</label>
                <select id="shift-staff" value={shiftStaffId} onChange={(e) => setShiftStaffId(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="">Select staff</option>
                  {staffOptions.map((member) => <option key={member.id} value={member.id}>{member.fullName} ({member.designation})</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="shift-date" className="text-xs font-medium">Date *</label>
                <input id="shift-date" type="date" value={shiftDate} onChange={(e) => setShiftDate(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="shift-type" className="text-xs font-medium">Shift</label>
                <select id="shift-type" value={shift} onChange={(e) => setShift(e.target.value as ApiShiftType)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="MORNING">Morning</option>
                  <option value="EVENING">Evening</option>
                  <option value="NIGHT">Night</option>
                  <option value="ROTATING">Rotating</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="shift-start" className="text-xs font-medium">Start time</label>
                <input id="shift-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="shift-end" className="text-xs font-medium">End time</label>
                <input id="shift-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="sm:col-span-2">
                <Button size="sm" disabled={!shiftStaffId || shiftDate < from || !startTime || !endTime || scheduleMutation.isPending} onClick={() => scheduleMutation.mutate()}>
                  {scheduleMutation.isPending ? "Adding…" : "Add shift"}
                </Button>
                <p className="mt-1 text-xs text-muted-foreground">The shift date must be inside the visible rota range.</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Add leave request</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="leave-staff" className="text-xs font-medium">Staff *</label>
                <select id="leave-staff" value={leaveStaffId} onChange={(e) => setLeaveStaffId(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
                  <option value="">Select staff</option>
                  {staffOptions.map((member) => <option key={member.id} value={member.id}>{member.fullName} ({member.designation})</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="leave-type" className="text-xs font-medium">Leave type</label>
                <input id="leave-type" value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="leave-start" className="text-xs font-medium">Start date</label>
                <input id="leave-start" type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="leave-end" className="text-xs font-medium">End date</label>
                <input id="leave-end" type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="space-y-1">
                <label htmlFor="leave-reason" className="text-xs font-medium">Reason</label>
                <input id="leave-reason" value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
              </div>
              <div className="sm:col-span-2">
                <Button size="sm" disabled={!leaveStaffId || !leaveType.trim() || leaveEnd < leaveStart || leaveMutation.isPending} onClick={() => leaveMutation.mutate()}>
                  {leaveMutation.isPending ? "Saving…" : "Create leave request"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {error && <p className="mb-4 text-sm text-destructive" role="alert">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Rota ({schedules.length})</CardTitle></CardHeader>
          <CardContent>
            {schedulesQuery.isLoading ? <LoadingBlock /> : schedulesQuery.isError ? (
              <ErrorBlock error={schedulesQuery.error} onRetry={() => schedulesQuery.refetch()} fallback="Could not load the rota." />
            ) : schedules.length === 0 ? (
              <p className="text-sm text-muted-foreground">No shifts in this date range.</p>
            ) : (
              <div className="space-y-2">
                {schedules.map((entry) => (
                  <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                    <div>
                      <p className="font-medium">{entry.staff.fullName} · {entry.shift.toLowerCase()}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(new Date(entry.shiftDate))} · {entry.startTime}–{entry.endTime}</p>
                    </div>
                    {canManage && (
                      <Button size="sm" variant="outline" className="text-destructive" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate(entry.id)}>Remove</Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Leave requests ({leaves.length})</CardTitle></CardHeader>
          <CardContent>
            {leavesQuery.isLoading ? <LoadingBlock /> : leavesQuery.isError ? (
              <ErrorBlock error={leavesQuery.error} onRetry={() => leavesQuery.refetch()} fallback="Could not load leave requests." />
            ) : leaves.length === 0 ? (
              <p className="text-sm text-muted-foreground">No leave requests yet.</p>
            ) : (
              <div className="space-y-2">
                {leaves.map((leave) => (
                  <div key={leave.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{leave.staff.fullName} · {leave.leaveType}</p>
                      <StatusBadge status={leave.status.toLowerCase()} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDate(new Date(leave.startDate))} – {formatDate(new Date(leave.endDate))}
                      {leave.reason ? ` · ${leave.reason}` : ""}
                    </p>
                    {canManage && leave.status === "PENDING" && (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" disabled={leaveDecision.isPending} onClick={() => leaveDecision.mutate({ id: leave.id, status: "APPROVED" })}>Approve</Button>
                        <Button size="sm" variant="outline" className="text-destructive" disabled={leaveDecision.isPending} onClick={() => leaveDecision.mutate({ id: leave.id, status: "REJECTED" })}>Reject</Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
