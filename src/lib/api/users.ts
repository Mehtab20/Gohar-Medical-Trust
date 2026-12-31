import { ApiError, apiRequest } from "./http";

export interface ApiRole {
  id: string;
  slug: string;
  name: string;
  description: string;
  rank: number;
  isSystem: boolean;
  permissionCount: number;
  userCount: number;
}

export interface ApiUserRole {
  id: string;
  slug: string;
  name: string;
}

export interface ApiUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  staffNumber: string | null;
  departmentId: string | null;
  department: { id: string; code: string; name: string } | null;
  isActive: boolean;
  mfaRequired: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  roles: ApiUserRole[];
}

export interface UserList {
  items: ApiUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiIdentity {
  id: string;
  email: string;
  fullName: string;
  departmentId: string | null;
  roles: string[];
  permissions: string[];
  breakGlass: unknown;
}

export interface ListUsersParams {
  search?: string;
  roleSlug?: string;
  isActive?: boolean;
  page?: number;
  pageSize?: number;
}

export interface CreateUserInput {
  email: string;
  fullName: string;
  phone?: string;
  staffNumber?: string;
  departmentId?: string;
  roleSlugs: string[];
  mfaRequired?: boolean;
  temporaryPassword?: string;
}

export interface UpdateUserInput {
  fullName?: string;
  phone?: string | null;
  staffNumber?: string | null;
  departmentId?: string | null;
  mfaRequired?: boolean;
}

function queryString(params: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text.length > 0 ? `?${text}` : "";
}

export function listUsers(params: ListUsersParams = {}): Promise<UserList> {
  return apiRequest<UserList>(
    `/users${queryString({
      search: params.search,
      roleSlug: params.roleSlug,
      isActive: params.isActive,
      page: params.page,
      pageSize: params.pageSize,
    })}`,
  );
}

export function createUser(input: CreateUserInput): Promise<ApiUser> {
  return apiRequest<ApiUser>("/users", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateUser(id: string, input: UpdateUserInput): Promise<ApiUser> {
  return apiRequest<ApiUser>(`/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function setUserRoles(id: string, roleSlugs: string[]): Promise<ApiUser> {
  return apiRequest<ApiUser>(`/users/${encodeURIComponent(id)}/roles`, {
    method: "PUT",
    body: JSON.stringify({ roleSlugs }),
  });
}

export function deactivateUser(id: string): Promise<ApiUser> {
  return apiRequest<ApiUser>(`/users/${encodeURIComponent(id)}/deactivate`, {
    method: "POST",
  });
}

export function reactivateUser(id: string): Promise<ApiUser> {
  return apiRequest<ApiUser>(`/users/${encodeURIComponent(id)}/reactivate`, {
    method: "POST",
  });
}

export function getCurrentIdentity(): Promise<ApiIdentity> {
  return apiRequest<ApiIdentity>("/rbac/me");
}

export function listRoles(): Promise<{ items: ApiRole[] }> {
  return apiRequest<{ items: ApiRole[] }>("/rbac/roles");
}

export function hasPermission(identity: ApiIdentity | undefined, key: string): boolean {
  return identity?.permissions.includes(key) ?? false;
}

export function roleName(slug: string, roles: readonly ApiRole[]): string {
  return roles.find((role) => role.slug === slug)?.name ?? slug.replace(/_/g, " ");
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}
