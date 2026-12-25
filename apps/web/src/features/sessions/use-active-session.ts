import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/features/auth/auth-provider";

export type Session = components["schemas"]["Session"];

export const ACTIVE_SESSION_KEY = ["sessions", "active"] as const;

export const POLL_MS = 30_000;

export function useActiveSession() {
  const { token } = useAuth();

  return useQuery({
    queryKey: ACTIVE_SESSION_KEY,
    enabled: token !== null,
    refetchInterval: POLL_MS,
    queryFn: async () => {
      const { data, error, response } = await api.GET("/v1/sessions/active");
      if (response.status === 404) {
        return null;
      }
      if (error) {
        throw new Error(error.detail ?? "Could not load the active session.");
      }
      return data ?? null;
    },
  });
}
