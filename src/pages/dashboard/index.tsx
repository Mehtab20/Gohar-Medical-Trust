import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/data/stat-card";
import { useIdentity } from "@/hooks/use-identity";
import { canUse } from "@/lib/permissions";
import { listPatients } from "@/lib/api/patients";
import { listRecentAuditLogs } from "@/lib/api/audit";
import { getAppointmentOverview } from "@/lib/api/appointments";
import { getAdtOverview } from "@/lib/api/adt";
import { getApiErrorMessage } from "@/lib/api/http";
import { motion } from "framer-motion";
import {
  Bed,
  Calendar,
  DollarSign,
  FlaskConical,
  Receipt,
  Scan,
  Stethoscope,
  UserPlus,
  Users,
  ArrowRight,
  Activity,
  Clock3,
} from "lucide-react";
import { formatDateTime } from "@/lib/utils";

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05 } },
};

const itemVariants = {
  hidden: { y: 14, opacity: 0 },
  visible: { y: 0, opacity: 1 },
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const canReadAudit = canUse(identity, "audit_logs.view");
  const canViewPatients = canUse(identity, "patients.view");
  const canViewAppointments = canUse(identity, "appointments.view");
  const canViewAdt = canUse(identity, "adt.view");

  const patientsQuery = useQuery({
    queryKey: ["dashboard", "patients-total"],
    queryFn: () => listPatients({ page: 1, pageSize: 1 }),
    enabled: canViewPatients,
    retry: false,
  });
  const auditQuery = useQuery({
    queryKey: ["dashboard", "recent-audit"],
    queryFn: () => listRecentAuditLogs(8),
    enabled: canReadAudit,
    retry: false,
  });
  const appointmentsQuery = useQuery({
    queryKey: ["appointments", "overview"],
    queryFn: getAppointmentOverview,
    enabled: canViewAppointments,
    retry: false,
  });
  const adtQuery = useQuery({
    queryKey: ["dashboard", "adt-overview"],
    queryFn: getAdtOverview,
    enabled: canViewAdt,
    retry: false,
  });
  const auditLogs = auditQuery.data?.items ?? [];

  const quickActions = [
    { label: "Register a patient", description: "Add a new patient record", icon: UserPlus, href: "/patients/new", permission: "patients.create" },
    { label: "Book appointment", description: "Schedule a clinic visit", icon: Calendar, href: "/appointments/new", permission: "appointments.create" },
    { label: "Admit patient", description: "Assign a bed and start admission", icon: Stethoscope, href: "/patients/admit", permission: "adt.admit" },
    { label: "New lab order", description: "Request laboratory tests", icon: FlaskConical, href: "/lab/new", permission: "laboratory.create" },
    { label: "New imaging order", description: "Request radiology study", icon: Scan, href: "/radiology/new", permission: "radiology.create" },
    { label: "Create invoice", description: "Start a billing record", icon: Receipt, href: "/billing/new", permission: "billing.create" },
  ].filter((action) => canUse(identity, action.permission));

  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());

  const cards = [
    {
      label: "Total patients",
      value: canViewPatients ? (patientsQuery.isLoading ? "…" : patientsQuery.data?.total ?? "—") : "—",
      icon: <Users className="h-4 w-4" />,
      tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
      hint: canViewPatients ? "Registered patients" : "Permission needed",
    },
    {
      label: "Appointments today",
      value: canViewAppointments ? (appointmentsQuery.isLoading ? "…" : appointmentsQuery.data?.todayTotal ?? "—") : "—",
      icon: <Calendar className="h-4 w-4" />,
      tone: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
      hint: canViewAppointments
        ? appointmentsQuery.data
          ? `${appointmentsQuery.data.todayCompleted} completed · ${appointmentsQuery.data.upcoming} upcoming`
          : "No data yet"
        : "Permission needed",
    },
    {
      label: "Bed occupancy",
      value: canViewAdt ? (adtQuery.isLoading ? "…" : adtQuery.data ? `${adtQuery.data.occupancyRate}%` : "—") : "—",
      icon: <Bed className="h-4 w-4" />,
      tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      hint: canViewAdt
        ? adtQuery.data
          ? `${adtQuery.data.occupiedBeds} of ${adtQuery.data.totalBeds} beds · ${adtQuery.data.activeAdmissions} admitted`
          : "No data yet"
        : "Permission needed",
    },
    {
      label: "Pending lab",
      value: "—",
      icon: <FlaskConical className="h-4 w-4" />,
      tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
      hint: "Not connected yet",
    },
    {
      label: "Collected today",
      value: "—",
      icon: <DollarSign className="h-4 w-4" />,
      tone: "bg-green-500/10 text-green-600 dark:text-green-400",
      hint: "Not connected yet",
    },
    {
      label: "Outstanding",
      value: "—",
      icon: <Receipt className="h-4 w-4" />,
      tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
      hint: "Not connected yet",
    },
  ];

  return (
    <PageContainer>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
          <p className="eyebrow">Overview</p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-[1.7rem]">
            Welcome back, {identity?.fullName?.split(" ")[0] ?? "User"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Here is what is happening at Gohar Medical Trust today.
          </p>
        </motion.div>
        <div className="flex items-center gap-2 rounded-xl border bg-card px-3.5 py-2 text-sm text-muted-foreground shadow-card">
          <Clock3 className="h-4 w-4 text-primary" />
          {today}
        </div>
      </div>

      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="visible"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
      >
        {cards.map((card) => (
          <motion.div key={card.label} variants={itemVariants}>
            <StatCard
              label={card.label}
              value={card.value}
              icon={card.icon}
              tone={card.tone}
              hint={card.hint}
            />
          </motion.div>
        ))}
      </motion.div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <motion.div variants={itemVariants} initial="hidden" animate="visible" transition={{ delay: 0.15 }}>
          <Card className="h-full">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
              <CardTitle className="text-base">Quick actions</CardTitle>
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                {quickActions.length} available
              </span>
            </CardHeader>
            <CardContent>
              {quickActions.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No actions are available for your role.
                </div>
              ) : (
                <div className="grid gap-2.5">
                  {quickActions.map((action) => (
                    <button
                      key={action.label}
                      type="button"
                      onClick={() => navigate(action.href)}
                      className="group flex items-center gap-3 rounded-xl border bg-background px-3.5 py-3 text-left transition-all duration-150 hover:border-primary/30 hover:bg-primary/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        <action.icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{action.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{action.description}</span>
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="lg:col-span-2"
        >
          <Card className="h-full">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                <CardTitle className="text-base">Recent activity</CardTitle>
              </div>
              {canReadAudit && (
                <Button variant="ghost" size="sm" onClick={() => navigate("/admin/audit-log")}>
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {!canReadAudit ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Activity history is available to administrators.
                </div>
              ) : auditQuery.isLoading ? (
                <div className="space-y-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                      <Skeleton className="h-8 w-8 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-3 w-1/2" />
                        <Skeleton className="h-3 w-1/3" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : auditQuery.isError ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/[0.03] p-4 text-sm text-muted-foreground">
                  {getApiErrorMessage(auditQuery.error, "Could not load recent activity.")}
                  <Button variant="outline" size="sm" onClick={() => auditQuery.refetch()}>
                    Try again
                  </Button>
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  No activity recorded yet.
                </div>
              ) : (
                <ol className="relative space-y-0">
                  {auditLogs.map((entry, index) => (
                    <li key={entry.id} className="relative flex gap-3 pb-4 last:pb-0">
                      {index < auditLogs.length - 1 && (
                        <span
                          className="absolute left-[15px] top-8 h-[calc(100%-24px)] w-px bg-border"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-background text-[10px] font-semibold uppercase text-primary shadow-sm">
                        {(entry.actorEmail ?? "SY").slice(0, 2)}
                      </span>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <p className="truncate text-sm">
                          <span className="font-semibold capitalize">{entry.action}</span>{" "}
                          <span className="text-muted-foreground">on {entry.resourceType}</span>
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {entry.actorEmail ?? "System"}
                        </p>
                      </div>
                      <span className="shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
                        {formatDateTime(entry.createdAt)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </PageContainer>
  );
}
