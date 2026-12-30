import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";
import { addDays, dateToDay, dayToDate } from "@/lib/time";

// Keyed by the range, because the grid asks for a different one every time its month changes and
// a month already looked at should come back without a request.
export function plannedDaysKey(from: string, to: string) {
  return ["planned-days", { from, to }] as const;
}

export function usePlannedDays(from: string | null, to: string | null, enabled = true) {
  const { token } = useAuth();

  return useQuery({
    queryKey: plannedDaysKey(from ?? "", to ?? ""),
    enabled: enabled && token !== null && from !== null && to !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/tasks/planned-days", {
        params: { query: { from: from ?? "", to: to ?? "" } },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not read the planned days.");
      }
      return new Set(data.days.map((entry) => entry.day));
    },
  });
}

// The grid shows a week either side of the month it is on, so the range is widened to cover the
// days it actually draws rather than the month it is named after.
export function usePlannedMonth(opening: string, enabled = true) {
  const [month, setMonth] = useState(() => opening.slice(0, 7));
  const first = dayToDate(`${month}-01`);
  const next =
    first === undefined ? undefined : new Date(first.getFullYear(), first.getMonth() + 1, 1);
  const from = first === undefined ? null : addDays(dateToDay(first), -7);
  const to = next === undefined ? null : addDays(dateToDay(next), 7);
  const query = usePlannedDays(from, to, enabled);

  return {
    marked: query.data,
    onMonthChange: (shown: Date) => setMonth(dateToDay(shown).slice(0, 7)),
  };
}
