import { useAuthContext } from "@/providers/auth-provider";

export function useAuth() {
  const { isLoading, isAuthenticated, identity, signOut, refresh } = useAuthContext();
  return { isLoading, isAuthenticated, identity, signOut, refresh };
}
