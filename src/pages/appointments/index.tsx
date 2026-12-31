import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/data/status-badge";
import { StatCard } from "@/components/data/stat-card";
import { SearchInput } from "@/components/data/search-input";
import { formatDate } from "@/lib/utils";
import {
  Calendar as CalendarIcon,
  Plus,
  ChevronLeft,
  ChevronRight,
  Clock,
  AlertTriangle,
  Loader2,
  Settings2,
  CheckCircle2,
  XCircle,
  List,
  CalendarDays,
  CalendarRange,
} from "lucide-react";
import { getApiErrorMessage } from "@/lib/api/http";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_TYPE_LABELS,
  addDaysInput,
  getAppointmentOptions,
  getAppointmentOverview,
  getCalendarAppointments,
  getCalendarRange,
  getMonthGridDays,
  groupAppointmentsByDate,
  listAppointments,
  parseDateInput,
  toDateInput,
  type ApiAppointmentStatus,
  type AppointmentStatusKey,
  type AppointmentView,
  type CalendarView,
} from "@/lib/api/appointments";

const SELECT_CLASS =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3.5 text-sm shadow-sm transition-colors hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15";

type TabKey = "list" | CalendarView;

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: "list", label: "List", icon: <List className="h-3.5 w-3.5" /> },
  { key: "day", label: "Day", icon: <CalendarDays className="h-3.5 w-3.5" /> },
  { key: "week", label: "Week", icon: <CalendarRange className="h-3.5 w-3.5" /> },
  { key: "month", label: "Month", icon: <CalendarIcon className="h-3.5 w-3.5" /> },
];

const PAGE_SIZE = 10;

function priorityColor(priority: AppointmentView["priority"]): string {
  if (priority === "emergency") return "bg-red-500";
  if (priority === "urgent") return "bg-amber-500";
  return "bg-sky-500";
}

export default function AppointmentsPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canView = canUse(identity, "appointments.view");
  const canCreate = canUse(identity, "appointments.create");
  const canManageSchedule = canUse(identity, "appointments.manage_schedule");

  const todayStr = toDateInput(new Date());
  const [tab, setTab] = useState<TabKey>("list");
  const [anchorDate, setAnchorDate] = useState(todayStr);
  const [listDate, setListDate] = useState("");
  const [statusFilter, setStatusFilter] = useState<ApiAppointmentStatus | "">("");
  const [doctorId, setDoctorId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [listDate, statusFilter, doctorId, departmentId, deferredSearch]);

  const overviewQuery = useQuery({
    queryKey: ["appointments", "overview"],
    queryFn: getAppointmentOverview,
    enabled: canView,
    retry: false,
  });
  const optionsQuery = useQuery({
    queryKey: ["appointments", "options"],
    queryFn: getAppointmentOptions,
    enabled: canView,
    retry: false,
  });

  const isCalendar = tab !== "list";
  const range = useMemo(
    () => getCalendarRange(tab === "list" ? "day" : tab, anchorDate),
    [tab, anchorDate],
  );

  const listQuery = useQuery({
    queryKey: [
      "appointments",
      "list",
      listDate,
      statusFilter,
      doctorId,
      departmentId,
      deferredSearch.trim(),
      page,
    ],
    queryFn: () =>
      listAppointments({
        date: listDate || undefined,
        status: statusFilter || undefined,
        doctorId: doctorId || undefined,
        departmentId: departmentId || undefined,
        search: deferredSearch.trim() || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: canView && !isCalendar,
    retry: false,
  });

  const calendarQuery = useQuery({
    queryKey: ["appointments", "calendar", range.from, range.to, doctorId, departmentId],
    queryFn: () =>
      getCalendarAppointments({
        from: range.from,
        to: range.to,
        doctorId: doctorId || undefined,
        departmentId: departmentId || undefined,
      }),
    enabled: canView && isCalendar,
    retry: false,
  });

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Appointments" description="Schedule and manage patient appointments" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            You do not have permission to view appointments. Ask an administrator for
            `appointments.view`.
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  const overview = overviewQuery.data;
  const doctors = optionsQuery.data?.doctors ?? [];
  const departments = optionsQuery.data?.departments ?? [];
  const hasFilters = Boolean(listDate || statusFilter || doctorId || departmentId || search.trim());

  const shiftAnchor = (days: number) => setAnchorDate((value) => addDaysInput(value, days));
  const shiftMonth = (months: number) => {
    const date = parseDateInput(anchorDate);
    date.setMonth(date.getMonth() + months, 1);
    setAnchorDate(toDateInput(date));
  };

  const anchorLabel =
    tab === "month"
      ? parseDateInput(anchorDate).toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : tab === "week"
        ? `${formatDate(parseDateInput(range.from))} — ${formatDate(parseDateInput(range.to))}`
        : formatDate(parseDateInput(anchorDate));

  const calendarItems = calendarQuery.data ?? [];
  const grouped = groupAppointmentsByDate(calendarItems);

  const renderList = () => {
    if (listQuery.isLoading) {
      return (
        <div className="flex justify-center py-16" role="status" aria-label="Loading appointments">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      );
    }
    if (listQuery.isError) {
      return (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <AlertTriangle className="h-8 w-8 text-destructive/70" />
          <p className="text-sm text-muted-foreground" role="alert">
            {getApiErrorMessage(listQuery.error, "Could not load appointments.")}
          </p>
          <Button size="sm" variant="outline" onClick={() => listQuery.refetch()}>
            Try again
          </Button>
        </div>
      );
    }
    const data = listQuery.data;
    if (!data || data.items.length === 0) {
      return (
        <div className="flex flex-col items-center py-16 text-center">
          <CalendarIcon className="h-12 w-12 text-muted-foreground/50" />
          <h3 className="mt-4 text-lg font-semibold">
            {hasFilters ? "No appointments match these filters" : "No appointments yet"}
          </h3>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            {hasFilters
              ? "Change the date, status or doctor filter to see more results."
              : "Book the first appointment to see it here."}
          </p>
          {canCreate && (
            <Button className="mt-4" onClick={() => navigate("/appointments/new")}>
              <Plus className="mr-2 h-4 w-4" /> Book appointment
            </Button>
          )}
        </div>
      );
    }
    const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
    return (
      <>
        <div className="divide-y divide-border">
          {data.items.map((apt) => (
            <AppointmentRow key={apt.id} appointment={apt} onOpen={() => navigate(`/appointments/${apt.id}`)} />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <span>
            Showing {(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.total)} of{" "}
            {data.total}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span>
              Page {data.page} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </>
    );
  };

  const renderCalendar = () => {
    if (calendarQuery.isLoading) {
      return (
        <div className="flex justify-center py-16" role="status" aria-label="Loading calendar">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      );
    }
    if (calendarQuery.isError) {
      return (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <AlertTriangle className="h-8 w-8 text-destructive/70" />
          <p className="text-sm text-muted-foreground" role="alert">
            {getApiErrorMessage(calendarQuery.error, "Could not load the calendar.")}
          </p>
          <Button size="sm" variant="outline" onClick={() => calendarQuery.refetch()}>
            Try again
          </Button>
        </div>
      );
    }

    if (tab === "day") {
      const dayItems = grouped.get(anchorDate) ?? [];
      if (dayItems.length === 0) {
        return (
          <div className="flex flex-col items-center py-16 text-center">
            <CalendarIcon className="h-12 w-12 text-muted-foreground/50" />
            <h3 className="mt-4 text-lg font-semibold">No appointments on {formatDate(parseDateInput(anchorDate))}</h3>
            <p className="mt-2 text-sm text-muted-foreground">Choose another day or book an appointment.</p>
            {canCreate && (
              <Button className="mt-4" onClick={() => navigate("/appointments/new")}>
                <Plus className="mr-2 h-4 w-4" /> Book appointment
              </Button>
            )}
          </div>
        );
      }
      return (
        <div className="divide-y divide-border">
          {dayItems.map((apt) => (
            <AppointmentRow key={apt.id} appointment={apt} onOpen={() => navigate(`/appointments/${apt.id}`)} />
          ))}
        </div>
      );
    }

    if (tab === "week") {
      const days = Array.from({ length: 7 }, (_, index) => addDaysInput(range.from, index));
      return (
        <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-7">
          {days.map((day) => {
            const items = grouped.get(day) ?? [];
            const date = parseDateInput(day);
            return (
              <div
                key={day}
                className={`min-h-[120px] rounded-xl border p-2 ${
                  day === todayStr ? "border-primary/40 bg-primary/5" : "border-border bg-background"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(day);
                    setTab("day");
                  }}
                  className="mb-2 flex w-full items-baseline justify-between text-left"
                >
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {date.toLocaleDateString(undefined, { weekday: "short" })}
                  </span>
                  <span className="text-sm font-bold">{date.getDate()}</span>
                </button>
                {items.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground/70">No appointments</p>
                ) : (
                  <div className="space-y-1.5">
                    {items.map((apt) => (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => navigate(`/appointments/${apt.id}`)}
                        className="w-full rounded-lg border border-border bg-card px-2 py-1.5 text-left text-[11px] transition-colors hover:border-primary/40"
                      >
                        <span className="flex items-center justify-between gap-1">
                          <span className="font-semibold">{apt.startTime}</span>
                          <span className={`h-1.5 w-1.5 rounded-full ${priorityColor(apt.priority)}`} />
                        </span>
                        <span className="mt-0.5 block truncate font-medium">{apt.patient.fullName}</span>
                        <span className="block truncate text-muted-foreground">{apt.doctor.fullName}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    // Month view
    const gridDays = getMonthGridDays(anchorDate);
    const month = parseDateInput(anchorDate).getMonth();
    return (
      <div className="p-3">
        <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
            <span key={label} className="py-1">
              {label}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {gridDays.map((day) => {
            const items = grouped.get(day) ?? [];
            const inMonth = parseDateInput(day).getMonth() === month;
            return (
              <button
                key={day}
                type="button"
                onClick={() => {
                  setAnchorDate(day);
                  setTab("day");
                }}
                className={`min-h-[84px] rounded-lg border p-1.5 text-left transition-colors hover:border-primary/40 ${
                  day === anchorDate
                    ? "border-primary bg-primary/5"
                    : "border-border"
                } ${inMonth ? "bg-background" : "bg-muted/30 text-muted-foreground"}`}
              >
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                    day === todayStr ? "bg-primary text-primary-foreground" : ""
                  }`}
                >
                  {parseDateInput(day).getDate()}
                </span>
                <div className="mt-1 space-y-0.5">
                  {items.slice(0, 2).map((apt) => (
                    <p key={apt.id} className="truncate rounded bg-primary/10 px-1 py-0.5 text-[10px] font-medium">
                      {apt.startTime} {apt.patient.fullName}
                    </p>
                  ))}
                  {items.length > 2 && (
                    <p className="px-1 text-[10px] text-muted-foreground">+{items.length - 2} more</p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <PageContainer>
      <PageHeader
        title="Appointments"
        description="Book, confirm and track every clinic visit"
        actions={
          <div className="flex flex-wrap gap-2">
            {canManageSchedule && (
              <Button variant="outline" onClick={() => navigate("/appointments/schedule")}>
                <Settings2 className="mr-2 h-4 w-4" /> Doctor schedules
              </Button>
            )}
            {canCreate && (
              <Button onClick={() => navigate("/appointments/new")}>
                <Plus className="mr-2 h-4 w-4" /> Book appointment
              </Button>
            )}
          </div>
        }
      />

      {overviewQuery.isError && (
        <Card className="mb-4 border-destructive/30">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span role="alert">
              {getApiErrorMessage(overviewQuery.error, "Could not load appointment counters.")}
            </span>
            <Button size="sm" variant="outline" onClick={() => overviewQuery.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatCard
          label="Total appointments"
          value={overview ? overview.total : "…"}
          icon={<CalendarIcon className="h-4 w-4" />}
        />
        <StatCard
          label="Today"
          value={overview ? overview.todayTotal : "…"}
          icon={<Clock className="h-4 w-4" />}
          hint={overview ? `${overview.todayCompleted} completed · ${overview.todayInProgress} in progress` : undefined}
          tone="bg-sky-50 text-sky-600"
        />
        <StatCard
          label="Pending requests"
          value={overview ? overview.pendingRequests : "…"}
          icon={<AlertTriangle className="h-4 w-4" />}
          tone="bg-amber-50 text-amber-600"
        />
        <StatCard
          label="Confirmed"
          value={overview ? overview.confirmed : "…"}
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="bg-indigo-50 text-indigo-600"
        />
        <StatCard
          label="Completed"
          value={overview ? overview.completed : "…"}
          icon={<CheckCircle2 className="h-4 w-4" />}
          tone="bg-emerald-50 text-emerald-600"
        />
        <StatCard
          label="Cancelled / no-show"
          value={overview ? overview.cancelled + overview.noShow : "…"}
          icon={<XCircle className="h-4 w-4" />}
          hint={overview ? `${overview.cancelled} cancelled · ${overview.noShow} no-show` : undefined}
          tone="bg-rose-50 text-rose-600"
        />
      </div>

      <Card className="mb-4">
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-muted p-1" role="tablist" aria-label="Appointment view">
              {TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.key}
                  onClick={() => setTab(item.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    tab === item.key
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>

            {isCalendar ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => (tab === "month" ? shiftMonth(-1) : shiftAnchor(tab === "week" ? -7 : -1))}
                  aria-label="Previous period"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <h3 className="min-w-[170px] text-center text-sm font-semibold">{anchorLabel}</h3>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => (tab === "month" ? shiftMonth(1) : shiftAnchor(tab === "week" ? 7 : 1))}
                  aria-label="Next period"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button variant="outline" size="sm" onClick={() => setAnchorDate(todayStr)}>
                  Today
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  aria-label="Filter by date"
                  value={listDate}
                  onChange={(event) => setListDate(event.target.value)}
                  className="w-40"
                />
                {listDate && (
                  <Button variant="ghost" size="sm" onClick={() => setListDate("")}>
                    All dates
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search patient, MRN, doctor, reason..."
            />
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as ApiAppointmentStatus | "")}
              className={SELECT_CLASS}
            >
              <option value="">All statuses</option>
              {(Object.keys(APPOINTMENT_STATUS_LABELS) as AppointmentStatusKey[]).map((key) => (
                <option key={key} value={key.toUpperCase()}>
                  {APPOINTMENT_STATUS_LABELS[key]}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by doctor"
              value={doctorId}
              onChange={(event) => setDoctorId(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">All doctors</option>
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.fullName}
                  {doctor.departmentName ? ` · ${doctor.departmentName}` : ""}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by department"
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">All departments</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>
          {optionsQuery.isError && (
            <p className="text-xs text-destructive" role="alert">
              {getApiErrorMessage(optionsQuery.error, "Could not load doctors and departments.")}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">{isCalendar ? renderCalendar() : renderList()}</CardContent>
      </Card>
    </PageContainer>
  );
}

function AppointmentRow({
  appointment: apt,
  onOpen,
}: {
  appointment: AppointmentView;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
    >
      <div className="w-20 shrink-0 text-center">
        <p className="text-sm font-semibold tabular-nums">{apt.startTime}</p>
        <p className="text-[11px] text-muted-foreground tabular-nums">{apt.endTime}</p>
        <p className="text-[10px] text-muted-foreground">{formatDate(parseDateInput(apt.date))}</p>
      </div>
      <div className={`h-12 w-1 shrink-0 rounded-full ${priorityColor(apt.priority)}`} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-medium">{apt.patient.fullName}</p>
          <StatusBadge status={apt.status} />
          {apt.priority !== "routine" && (
            <span
              className={`text-[11px] font-semibold capitalize ${
                apt.priority === "emergency" ? "text-red-600" : "text-amber-600"
              }`}
            >
              {apt.priority}
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {APPOINTMENT_TYPE_LABELS[apt.appointmentType]}
          {apt.reason ? ` · ${apt.reason}` : ""}
          {` · ${apt.doctor.fullName}`}
          {` · ${apt.department.name}`}
        </p>
      </div>
      <ChevronRight className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
    </button>
  );
}
