import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";
import type { DailyStats } from "./model";

export interface ActivityWindow {
  from: string;
  to: string;
  stats: DailyStats[];
}

export function useActivity(from: string | undefined, to: string | undefined) {
  const { token } = useAuth();
  const ready = from !== undefined && to !== undefined;

  return useQuery<ActivityWindow>({
    queryKey: ["activity", from, to],
    enabled: token !== null && ready,
    staleTime: 0,
    // A range switch holds the last window on screen instead of dropping back to a skeleton. The
    // bounds travel with the rows so the page never fills one range's grid from another's data.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (from === undefined || to === undefined) {
        return { from: "", to: "", stats: [] };
      }
      const { data, error } = await api.GET("/v1/stats", {
        params: { query: { from, to } },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load activity.");
      }
      return { from, to, stats: data.stats };
    },
  });
}
