import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCurrentIdentity, isUnauthorized, type ApiIdentity } from "@/lib/api/users";
import { signOut as endSession } from "@/lib/api/auth";

interface AuthContextType {
  isLoading: boolean;
  isAuthenticated: boolean;
  /** The signed-in hospital account, with roles and permissions from the API. */
  identity: ApiIdentity | undefined;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  isLoading: true,
  isAuthenticated: false,
  identity: undefined,
  signOut: async () => {},
  refresh: async () => {},
});

/**
 * Session state comes from the REST API. `GET /rbac/me` reads the HTTP-only
 * cookie and answers with the account, its roles and its permissions. A 401
 * means there is no session, so the guard sends the user to sign in.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const identityQuery = useQuery({
    queryKey: ["identity"],
    queryFn: getCurrentIdentity,
    retry: false,
    staleTime: 60_000,
  });

  const identity = isUnauthorized(identityQuery.error) ? undefined : identityQuery.data;
  const isLoading = identityQuery.isLoading;
  const isAuthenticated = Boolean(identity);

  const signOut = useCallback(async () => {
    try {
      await endSession();
    } finally {
      queryClient.clear();
    }
  }, [queryClient]);

  const refresh = useCallback(async () => {
    await identityQuery.refetch();
  }, [identityQuery]);

  const value = useMemo(
    () => ({ isLoading, isAuthenticated, identity, signOut, refresh }),
    [isLoading, isAuthenticated, identity, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext() {
  return useContext(AuthContext);
}
