import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertTriangle, ArrowLeft, CalendarOff, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { getApiErrorMessage } from "@/lib/api/http";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import {
  DAY_LABELS,
  addDoctorTimeOff,
  getAppointmentOptions,
  getDoctorSchedule,
  removeDoctorTimeOff,
  setDoctorSchedule,
  toDateInput,
  type ScheduleBlock,
} from "@/lib/api/appointments";

const SELECT_CLASS =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15";

const EMPTY_BLOCK: ScheduleBlock = {
  dayOfWeek: 1,
  startTime: "09:00",
  endTime: "17:00",
  slotMinutes: 30,
  isActive: true,
  breaks: [],
};

export default function AppointmentSchedulePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const canView = canUse(identity, "appointments.view");
  const canManage = canUse(identity, "appointments.manage_schedule");
  const roles = identity?.roles ?? [];
  const isDoctorOnly =
    roles.includes("doctor") && !roles.includes("admin") && !roles.includes("super_admin");

  const optionsQuery = useQuery({
    queryKey: ["appointments", "options"],
    queryFn: getAppointmentOptions,
    enabled: canView,
    retry: false,
  });

  const doctors = optionsQuery.data?.doctors ?? [];
  const [doctorId, setDoctorId] = useState("");
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const [leaveDate, setLeaveDate] = useState("");
  const [leaveStart, setLeaveStart] = useState("");
  const [leaveEnd, setLeaveEnd] = useState("");
  const [leaveReason, setLeaveReason] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (doctorId) return;
    if (isDoctorOnly && identity?.id) {
      setDoctorId(identity.id);
    } else if (doctors.length > 0) {
      setDoctorId(doctors[0]!.id);
    }
  }, [doctorId, doctors, identity, isDoctorOnly]);

  const scheduleQuery = useQuery({
    queryKey: ["appointments", "schedule", doctorId],
    queryFn: () => getDoctorSchedule(doctorId),
    enabled: Boolean(doctorId) && canView,
    retry: false,
  });

  useEffect(() => {
    if (scheduleQuery.data) {
      setBlocks(scheduleQuery.data.schedules.map((block) => ({ ...block, breaks: block.breaks ?? [] })));
    }
  }, [scheduleQuery.data]);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["appointments", "schedule", doctorId] });

  const saveMutation = useMutation({
    mutationFn: () =>
      setDoctorSchedule(
        doctorId,
        blocks.map((block) => ({
          dayOfWeek: block.dayOfWeek,
          startTime: block.startTime,
          endTime: block.endTime,
          slotMinutes: block.slotMinutes,
          isActive: block.isActive ?? true,
          breaks: (block.breaks ?? []).map((item) => ({
            startTime: item.startTime,
            endTime: item.endTime,
            label: item.label ?? undefined,
          })),
        })),
      ),
    onSuccess: async () => {
      await refresh();
      setError("");
      toast.success("Schedule saved");
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not save the schedule.");
      setError(message);
      toast.error("Save failed", { description: message });
    },
  });

  const leaveMutation = useMutation({
    mutationFn: () =>
      addDoctorTimeOff(doctorId, {
        date: leaveDate,
        startTime: leaveStart || undefined,
        endTime: leaveEnd || undefined,
        reason: leaveReason.trim() || undefined,
      }),
    onSuccess: async () => {
      await refresh();
      setLeaveDate("");
      setLeaveStart("");
      setLeaveEnd("");
      setLeaveReason("");
      setError("");
      toast.success("Time off added");
    },
    onError: (err) => {
      const message = getApiErrorMessage(err, "Could not add time off.");
      setError(message);
      toast.error("Time off failed", { description: message });
    },
  });

  const removeLeaveMutation = useMutation({
    mutationFn: (id: string) => removeDoctorTimeOff(id),
    onSuccess: async () => {
      await refresh();
      toast.success("Time off removed");
    },
    onError: (err) => {
      setError(getApiErrorMessage(err, "Could not remove time off."));
    },
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Doctor schedules" description="Configure working hours, breaks and time off" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            You do not have permission to view schedules.
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  const updateBlock = (index: number, patch: Partial<ScheduleBlock>) => {
    setBlocks((current) => current.map((block, i) => (i === index ? { ...block, ...patch } : block)));
  };

  return (
    <PageContainer>
      <PageHeader
        title="Doctor schedules"
        description="Working hours and breaks that drive available appointment slots"
        actions={
          <Button variant="outline" onClick={() => navigate("/appointments")}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Back to appointments
          </Button>
        }
      />

      {!canManage && (
        <Card className="mb-4">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <AlertTriangle className="h-4 w-4" /> You can view schedules. Changing them needs
            `appointments.manage_schedule`.
          </CardContent>
        </Card>
      )}

      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-end gap-4 p-4">
          <div className="w-full max-w-xs space-y-2">
            <Label htmlFor="schedule-doctor">Doctor</Label>
            <select
              id="schedule-doctor"
              value={doctorId}
              onChange={(event) => {
                setDoctorId(event.target.value);
                setError("");
              }}
              disabled={isDoctorOnly}
              className={SELECT_CLASS}
            >
              <option value="">
                {optionsQuery.isLoading ? "Loading doctors…" : "Select doctor"}
              </option>
              {optionsQuery.data?.doctors
                .filter((doctor) => !isDoctorOnly || doctor.id === identity?.id)
                .map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.fullName}
                    {doctor.departmentName ? ` · ${doctor.departmentName}` : ""}
                  </option>
                ))}
            </select>
          </div>
          {scheduleQuery.data && (
            <p className="pb-2 text-xs text-muted-foreground">
              Times use the hospital timezone. Slots are generated only from the blocks below.
            </p>
          )}
        </CardContent>
      </Card>

      {error && (
        <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {!doctorId ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">Choose a doctor to see the schedule.</CardContent>
        </Card>
      ) : scheduleQuery.isLoading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading schedule">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : scheduleQuery.isError ? (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 p-6 text-sm">
            <span role="alert">{getApiErrorMessage(scheduleQuery.error, "Could not load the schedule.")}</span>
            <Button size="sm" variant="outline" onClick={() => scheduleQuery.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                <span>Weekly working blocks</span>
                {canManage && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => setBlocks((current) => [...current, { ...EMPTY_BLOCK, breaks: [] }])}
                    >
                      <Plus className="mr-1 h-4 w-4" /> Add block
                    </Button>
                    <Button
                      size="sm"
                      type="button"
                      disabled={saveMutation.isPending}
                      onClick={() => saveMutation.mutate()}
                    >
                      <Save className="mr-1 h-4 w-4" /> {saveMutation.isPending ? "Saving…" : "Save schedule"}
                    </Button>
                  </div>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {blocks.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No working hours configured. This doctor has no bookable slots until a block is added.
                  {canManage && (
                    <div className="mt-3">
                      <Button
                        size="sm"
                        onClick={() => setBlocks([{ ...EMPTY_BLOCK, breaks: [] }])}
                      >
                        <Plus className="mr-1 h-4 w-4" /> Add the first block
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                blocks.map((block, index) => (
                  <div key={index} className="rounded-xl border border-border bg-muted/20 p-3">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      <div className="space-y-1">
                        <Label htmlFor={`day-${index}`}>Day</Label>
                        <select
                          id={`day-${index}`}
                          value={block.dayOfWeek}
                          disabled={!canManage}
                          onChange={(event) => updateBlock(index, { dayOfWeek: Number(event.target.value) })}
                          className={SELECT_CLASS}
                        >
                          {DAY_LABELS.map((label, value) => (
                            <option key={label} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`start-${index}`}>Start</Label>
                        <Input
                          id={`start-${index}`}
                          type="time"
                          value={block.startTime}
                          disabled={!canManage}
                          onChange={(event) => updateBlock(index, { startTime: event.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`end-${index}`}>End</Label>
                        <Input
                          id={`end-${index}`}
                          type="time"
                          value={block.endTime}
                          disabled={!canManage}
                          onChange={(event) => updateBlock(index, { endTime: event.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`slot-${index}`}>Slot (minutes)</Label>
                        <Input
                          id={`slot-${index}`}
                          type="number"
                          min={5}
                          max={240}
                          step={5}
                          value={block.slotMinutes}
                          disabled={!canManage}
                          onChange={(event) =>
                            updateBlock(index, { slotMinutes: Number(event.target.value) || 30 })
                          }
                        />
                      </div>
                      {canManage && (
                        <div className="flex items-end">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="w-full text-red-600"
                            onClick={() => setBlocks((current) => current.filter((_, i) => i !== index))}
                          >
                            <Trash2 className="mr-1 h-4 w-4" /> Remove
                          </Button>
                        </div>
                      )}
                    </div>

                    {(block.breaks ?? []).length > 0 && (
                      <div className="mt-3 space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">Breaks</p>
                        {block.breaks.map((item, breakIndex) => (
                          <div key={breakIndex} className="grid gap-2 sm:grid-cols-4">
                            <Input
                              type="time"
                              aria-label="Break start"
                              value={item.startTime}
                              disabled={!canManage}
                              onChange={(event) => {
                                const next = [...block.breaks];
                                next[breakIndex] = { ...item, startTime: event.target.value };
                                updateBlock(index, { breaks: next });
                              }}
                            />
                            <Input
                              type="time"
                              aria-label="Break end"
                              value={item.endTime}
                              disabled={!canManage}
                              onChange={(event) => {
                                const next = [...block.breaks];
                                next[breakIndex] = { ...item, endTime: event.target.value };
                                updateBlock(index, { breaks: next });
                              }}
                            />
                            <Input
                              aria-label="Break label"
                              placeholder="Label (e.g. Lunch)"
                              value={item.label ?? ""}
                              disabled={!canManage}
                              maxLength={80}
                              onChange={(event) => {
                                const next = [...block.breaks];
                                next[breakIndex] = { ...item, label: event.target.value };
                                updateBlock(index, { breaks: next });
                              }}
                            />
                            {canManage && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  updateBlock(index, {
                                    breaks: block.breaks.filter((_, i) => i !== breakIndex),
                                  })
                                }
                              >
                                Remove break
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {canManage && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="mt-2"
                        onClick={() =>
                          updateBlock(index, {
                            breaks: [
                              ...(block.breaks ?? []),
                              { startTime: "13:00", endTime: "14:00", label: "Break" },
                            ],
                          })
                        }
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" /> Add break
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarOff className="h-4 w-4" /> Time off
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {canManage && (
                <div className="space-y-3 rounded-xl border border-border p-3">
                  <div className="space-y-1">
                    <Label htmlFor="leave-date">Date *</Label>
                    <Input
                      id="leave-date"
                      type="date"
                      min={toDateInput(new Date())}
                      value={leaveDate}
                      onChange={(event) => setLeaveDate(event.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="leave-start">From (optional)</Label>
                      <Input
                        id="leave-start"
                        type="time"
                        value={leaveStart}
                        onChange={(event) => setLeaveStart(event.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="leave-end">To (optional)</Label>
                      <Input
                        id="leave-end"
                        type="time"
                        value={leaveEnd}
                        onChange={(event) => setLeaveEnd(event.target.value)}
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">Leave both times empty to block the whole day.</p>
                  <div className="space-y-1">
                    <Label htmlFor="leave-reason">Reason</Label>
                    <Input
                      id="leave-reason"
                      value={leaveReason}
                      onChange={(event) => setLeaveReason(event.target.value)}
                      maxLength={200}
                      placeholder="e.g. Conference"
                    />
                  </div>
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={!leaveDate || leaveMutation.isPending}
                    onClick={() => leaveMutation.mutate()}
                  >
                    {leaveMutation.isPending ? "Adding…" : "Add time off"}
                  </Button>
                </div>
              )}

              {(scheduleQuery.data?.timeOff ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No time off recorded.</p>
              ) : (
                <ul className="space-y-2">
                  {scheduleQuery.data?.timeOff.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-border p-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium">{entry.date}</p>
                        <p className="text-xs text-muted-foreground">
                          {entry.startTime && entry.endTime ? `${entry.startTime} — ${entry.endTime}` : "Whole day"}
                          {entry.reason ? ` · ${entry.reason}` : ""}
                        </p>
                      </div>
                      {canManage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove time off on ${entry.date}`}
                          disabled={removeLeaveMutation.isPending}
                          onClick={() => removeLeaveMutation.mutate(entry.id)}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
