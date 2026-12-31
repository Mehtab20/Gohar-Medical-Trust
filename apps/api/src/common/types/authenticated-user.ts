export interface AuthenticatedUser {
  /** Internal application user id (not the Supabase auth id). */
  id: string;
  authUserId: string;
  email: string;
  fullName: string;
  departmentId: string | null;
  roleSlugs: string[];
  permissions: Set<string>;
  /** True when the current request used break-glass emergency access. */
  breakGlass: { reason: string; expiresAt: Date } | null;
}
