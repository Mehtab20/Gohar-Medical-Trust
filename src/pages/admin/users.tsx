import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, UserPlus } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page-container";
import { UserEditDialog } from "@/components/admin/user-edit-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/data/data-table";
import { SearchInput } from "@/components/data/search-input";
import { StatusBadge } from "@/components/data/status-badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { ROLES, ROLE_LABELS } from "@/lib/constants";
import { getApiErrorMessage } from "@/lib/api/http";
import {
  createUser,
  deactivateUser,
  getCurrentIdentity,
  hasPermission,
  listRoles,
  listUsers,
  reactivateUser,
  setUserRoles,
  type ApiRole,
  type ApiUser,
} from "@/lib/api/users";
import {
  toCreateUserInput,
  validateCreateUser,
  type FieldErrors,
} from "@/lib/validation/users";

const PAGE_SIZE = 25;

const fallbackRoles: ApiRole[] = ROLES.map((slug, index) => ({
  id: slug,
  slug,
  name: ROLE_LABELS[slug],
  description: "",
  rank: index,
  isSystem: true,
  permissionCount: 0,
  userCount: 0,
}));

export default function AdminUsersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const identityQuery = useQuery({
    queryKey: ["identity"],
    queryFn: getCurrentIdentity,
    retry: false,
  });
  const identity = identityQuery.data;
  const canView = hasPermission(identity, "users.view");
  const canManage = hasPermission(identity, "users.manage");
  const canAssignRoles = hasPermission(identity, "users.assign_roles");
  const canCreate = canManage && canAssignRoles;
  const isSuperAdmin = identity?.roles.includes("super_admin") ?? false;

  const rolesQuery = useQuery({
    queryKey: ["roles"],
    queryFn: listRoles,
    enabled: canView,
  });
  const roles = rolesQuery.data?.items ?? fallbackRoles;

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const usersQuery = useQuery({
    queryKey: ["users", { search, page, pageSize: PAGE_SIZE }],
    queryFn: () =>
      listUsers({
        search: search.trim() || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: canView,
    placeholderData: keepPreviousData,
  });

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("receptionist");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [editingUser, setEditingUser] = useState<ApiUser | null>(null);

  const refreshLists = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["users"] }),
      queryClient.invalidateQueries({ queryKey: ["roles"] }),
    ]);

  const createMutation = useMutation({
    mutationFn: createUser,
    onSuccess: async () => {
      await refreshLists();
      toast.success("User created");
      setFullName("");
      setEmail("");
      setPhone("");
      setRole("receptionist");
      setFieldErrors({});
      setFormError("");
    },
    onError: (error) => {
      setFormError(getApiErrorMessage(error, "Could not create the user."));
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ id, roleSlugs }: { id: string; roleSlugs: string[] }) =>
      setUserRoles(id, roleSlugs),
    onSuccess: async () => {
      await refreshLists();
      toast.success("Role updated");
    },
    onError: (error) => {
      toast.error(getApiErrorMessage(error, "Could not update the role."));
    },
  });

  const activeMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      active ? reactivateUser(id) : deactivateUser(id),
    onSuccess: async (_user, variables) => {
      await refreshLists();
      toast.success(variables.active ? "User activated" : "User deactivated");
    },
    onError: (error) => {
      toast.error(getApiErrorMessage(error, "Could not update the user."));
    },
  });

  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  const createRoleOptions = roles.filter(
    (item) => item.slug !== "super_admin" || isSuperAdmin,
  );
  const selectedCreateRole = createRoleOptions.some((item) => item.slug === role)
    ? role
    : (createRoleOptions[0]?.slug ?? "");

  function canManageTarget(user: ApiUser): boolean {
    return isSuperAdmin || !user.roles.some((item) => item.slug === "super_admin");
  }

  function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    setFieldErrors({});

    const values = { fullName, email, phone, roleSlug: selectedCreateRole };
    const errors = validateCreateUser(values);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    createMutation.mutate(toCreateUserInput(values, selectedCreateRole));
  }

  const rows = (usersQuery.data?.items ?? []).map((user) => ({ ...user, _id: user.id }));
  const total = usersQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (identityQuery.isLoading) {
    return (
      <PageContainer>
        <PageHeader title="Users & Roles" description="Accounts, access levels, and account status" />
        <div className="flex min-h-[30vh] items-center justify-center" role="status">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      </PageContainer>
    );
  }

  if (identityQuery.isError) {
    return (
      <PageContainer>
        <PageHeader title="Users & Roles" description="Accounts, access levels, and account status" />
        <Card>
          <CardContent className="space-y-4 p-6">
            <p className="text-sm text-destructive" role="alert">
              {getApiErrorMessage(identityQuery.error, "Could not load your permissions.")}
            </p>
            <div className="flex gap-2">
              <Button onClick={() => navigate("/auth")}>Go to sign in</Button>
              <Button variant="outline" onClick={() => identityQuery.refetch()}>
                Try again
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  if (!canView) {
    return (
      <PageContainer>
        <PageHeader title="Users & Roles" description="Accounts, access levels, and account status" />
        <Card>
          <CardContent className="p-6">
            <p className="text-sm text-muted-foreground" role="alert">
              You do not have permission to view user accounts.
            </p>
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Users & Roles"
        description="Accounts, access levels, and account status"
        actions={
          <Button variant="outline" onClick={() => navigate("/staff/new")}>
            <UserPlus className="mr-2 h-4 w-4" /> Add staff profile
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className={canCreate ? "lg:col-span-2" : "lg:col-span-3"}>
          <CardContent className="space-y-4 p-6">
            <SearchInput
              placeholder="Search name, email, or staff number…"
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
            />

            {usersQuery.isLoading ? (
              <div className="flex min-h-[20vh] items-center justify-center" role="status">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              </div>
            ) : usersQuery.isError ? (
              <div className="space-y-3 py-8 text-center" role="alert">
                <p className="text-sm text-destructive">
                  {getApiErrorMessage(usersQuery.error, "Could not load users.")}
                </p>
                <Button variant="outline" size="sm" onClick={() => usersQuery.refetch()}>
                  Try again
                </Button>
              </div>
            ) : (
              <>
                <DataTable
                  columns={[
                    {
                      key: "name",
                      header: "User",
                      render: (user) => (
                        <div>
                          <p className="font-medium">{user.fullName}</p>
                          <p className="text-xs text-muted-foreground">{user.email}</p>
                        </div>
                      ),
                    },
                    {
                      key: "role",
                      header: "Role",
                      render: (user) => {
                        const slugs = user.roles.map((item) => item.slug);
                        const value = slugs.length === 1 ? (slugs[0] ?? "") : "";
                        const roleLocked =
                          !canAssignRoles ||
                          !canManageTarget(user) ||
                          user.id === identity?.id ||
                          (roleMutation.isPending && roleMutation.variables?.id === user.id);

                        return (
                          <NativeSelect
                            aria-label={`Role for ${user.fullName}`}
                            value={value}
                            className="h-8 w-40 text-xs"
                            disabled={roleLocked}
                            title={
                              roleLocked
                                ? "You cannot change this role here."
                                : "This replaces all roles. Use Edit for more than one role."
                            }
                            onChange={(event) => {
                              const nextRole = event.target.value;
                              if (nextRole) roleMutation.mutate({ id: user.id, roleSlugs: [nextRole] });
                            }}
                          >
                            {slugs.length !== 1 && (
                              <option value="" disabled>
                                {slugs.length === 0 ? "No role" : "Multiple roles"}
                              </option>
                            )}
                            {roles.map((item) => (
                              <option
                                key={item.slug}
                                value={item.slug}
                                disabled={item.slug === "super_admin" && !isSuperAdmin}
                              >
                                {item.name}
                              </option>
                            ))}
                          </NativeSelect>
                        );
                      },
                    },
                    {
                      key: "status",
                      header: "Status",
                      render: (user) => (
                        <StatusBadge status={user.isActive ? "active" : "inactive"} />
                      ),
                    },
                    {
                      key: "actions",
                      header: "",
                      render: (user) => {
                        const targetLocked = !canManageTarget(user);
                        const self = user.id === identity?.id;
                        const busy =
                          (activeMutation.isPending && activeMutation.variables?.id === user.id) ||
                          (roleMutation.isPending && roleMutation.variables?.id === user.id);

                        return (
                          <div className="flex items-center justify-end gap-1">
                            {(canManage || canAssignRoles) && (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={targetLocked || busy}
                                title={targetLocked ? "Only a super administrator can edit this account." : undefined}
                                onClick={() => setEditingUser(user)}
                              >
                                Edit
                              </Button>
                            )}
                            {canManage && (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={self || targetLocked || busy}
                                title={
                                  self
                                    ? "You cannot change your own account status."
                                    : targetLocked
                                      ? "Only a super administrator can change this account."
                                      : undefined
                                }
                                onClick={() =>
                                  activeMutation.mutate({ id: user.id, active: !user.isActive })
                                }
                              >
                                {busy ? "Saving…" : user.isActive ? "Deactivate" : "Activate"}
                              </Button>
                            )}
                          </div>
                        );
                      },
                    },
                  ]}
                  data={rows}
                  emptyMessage="No users match your search"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
                  <p className="text-muted-foreground">
                    {total} {total === 1 ? "user" : "users"}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page <= 1 || usersQuery.isFetching}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      Previous
                    </Button>
                    <span className="text-muted-foreground">
                      Page {page} of {totalPages}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page >= totalPages || usersQuery.isFetching}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {canCreate && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Plus className="h-4 w-4 text-primary" /> New user
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="space-y-3" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="new-user-name">Full name *</Label>
                  <Input
                    id="new-user-name"
                    value={fullName}
                    onChange={(event) => {
                      setFullName(event.target.value);
                      clearFieldError("fullName");
                    }}
                    aria-invalid={Boolean(fieldErrors.fullName)}
                    aria-describedby={fieldErrors.fullName ? "new-user-name-error" : undefined}
                  />
                  {fieldErrors.fullName && (
                    <p id="new-user-name-error" className="text-sm text-destructive" role="alert">
                      {fieldErrors.fullName}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-user-email">Email *</Label>
                  <Input
                    id="new-user-email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      clearFieldError("email");
                    }}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? "new-user-email-error" : undefined}
                  />
                  {fieldErrors.email && (
                    <p id="new-user-email-error" className="text-sm text-destructive" role="alert">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-user-role">Role</Label>
                  <NativeSelect
                    id="new-user-role"
                    value={selectedCreateRole}
                    onChange={(event) => {
                      setRole(event.target.value);
                      clearFieldError("roleSlug");
                    }}
                    aria-invalid={Boolean(fieldErrors.roleSlug)}
                  >
                    {createRoleOptions.map((item) => (
                      <option key={item.slug} value={item.slug}>
                        {item.name}
                      </option>
                    ))}
                  </NativeSelect>
                  {fieldErrors.roleSlug && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.roleSlug}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-user-phone">Phone</Label>
                  <Input
                    id="new-user-phone"
                    value={phone}
                    onChange={(event) => {
                      setPhone(event.target.value);
                      clearFieldError("phone");
                    }}
                    placeholder="Optional"
                    aria-invalid={Boolean(fieldErrors.phone)}
                  />
                  {fieldErrors.phone && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={createMutation.isPending || createRoleOptions.length === 0}
                >
                  {createMutation.isPending ? "Creating…" : "Create user"}
                </Button>
                {formError && (
                  <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
                    {formError}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  The user signs in with this email. Add a staff profile after creating the account.
                </p>
              </form>
            </CardContent>
          </Card>
        )}
      </div>

      {editingUser && (
        <UserEditDialog
          key={editingUser.id}
          user={editingUser}
          roles={roles}
          canManageProfile={canManage}
          canAssignRoles={canAssignRoles && canManageTarget(editingUser)}
          canManageSuperAdmin={isSuperAdmin}
          onClose={() => setEditingUser(null)}
        />
      )}
    </PageContainer>
  );
}
