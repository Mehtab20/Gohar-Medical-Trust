import { useIdentity } from "@/hooks/use-identity";

/** The signed-in account from the REST API. Kept as an alias for old imports. */
export function useCurrentUser() {
  return useIdentity();
}
