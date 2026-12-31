import { useAuthContext } from "@/providers/auth-provider";

/**
 * The signed-in account from the REST API, with its roles and permissions.
 * Use this for navigation and permission checks.
 */
export function useIdentity() {
  return useAuthContext().identity;
}
