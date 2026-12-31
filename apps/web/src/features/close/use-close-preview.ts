import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

// A task changed here already invalidates the readout, so the poll is here for the day itself: the
// header is never unmounted, and a tab left open past the workspace's day start would otherwise go
// on reporting yesterday until something happened to be written.
const POLL_MS = 60_000;

export function useClosePreview() {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["close"],
    enabled: token !== null,
    refetchInterval: POLL_MS,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/close");
      if (error) {
        throw new Error(error.detail ?? "Could not load the day.");
      }
      return data;
    },
  });
}
