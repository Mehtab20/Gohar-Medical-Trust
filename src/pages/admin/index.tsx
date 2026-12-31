import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/data/stat-card";
import { StatusBadge } from "@/components/data/status-badge";
import { getAdminOverview } from "@/lib/api/admin";
import { hasPermission } from "@/lib/api/users";
import { useIdentity } from "@/hooks/use-identity";
import { BedDouble, Building2, ClipboardList, ScrollText, Settings, ShieldCheck, Users } from "lucide-react";

const links = [
  { href: "/admin/users", title: "Users & roles", description: "Create accounts and change access levels", icon: Users },
  { href: "/admin/departments", title: "Departments", description: "Clinical and support departments", icon: Building2 },
  { href: "/admin/rooms", title: "Rooms & beds", description: "Wards, private rooms, ICU, and theatres", icon: BedDouble },
  { href: "/admin/audit-log", title: "Audit log", description: "Every recorded change with user and time", icon: ScrollText },
  { href: "/admin/settings", title: "Hospital settings", description: "Contact details, tax, and slot length", icon: Settings },
];

export default function AdminPage() {
  const navigate = useNavigate();
  const identity = useIdentity();
  const allowed = hasPermission(identity, "users.view");
  const overviewQuery = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: getAdminOverview,
    enabled: allowed,
    retry: false,
  });
  const overview = overviewQuery.data;

  if (!allowed) {
    return (
      <PageContainer>
        <PageHeader title="Administration" description="System configuration and access control" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            You do not have permission to view administration.
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="Administration" description="System configuration and access control" />

      {overviewQuery.isError && (
        <Card className="mb-6 border-destructive/30">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span role="alert">
              {overviewQuery.error instanceof Error
                ? overviewQuery.error.message
                : "Could not load the overview."}
            </span>
            <Button size="sm" variant="outline" onClick={() => overviewQuery.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Users" value={overview?.users ?? 0} icon={<Users className="h-4 w-4" />} hint={`${overview?.activeUsers ?? 0} active`} />
        <StatCard label="Staff profiles" value={overview?.staff ?? "—"} icon={<ShieldCheck className="h-4 w-4" />} tone="bg-blue-50 text-blue-600" hint="Coming with the Staff module" />
        <StatCard label="Departments" value={overview?.departments ?? 0} icon={<Building2 className="h-4 w-4" />} tone="bg-green-50 text-green-600" />
        <StatCard label="Beds" value={overview?.beds ?? 0} icon={<BedDouble className="h-4 w-4" />} tone="bg-amber-50 text-amber-600" hint={`${overview?.rooms ?? 0} rooms`} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <button key={link.href} onClick={() => navigate(link.href)} className="text-left">
              <Card className="h-full transition-shadow hover:shadow-md">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Icon className="h-4 w-4 text-primary" /> {link.title}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{link.description}</p>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardList className="h-4 w-4 text-primary" /> Users by role
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {overviewQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (overview?.byRole ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No users yet.</p>
          ) : (
            overview!.byRole.map((row) => (
              <span key={row.role} className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm">
                <StatusBadge status={row.role} />
                <span className="font-medium">{row.count}</span>
              </span>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
