import { useQueries } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/features/auth/auth-provider";

export type Task = components["schemas"]["Task"];

// The picker filters what it holds, so it reads the route's whole page rather than paging.
const PAGE_SIZE = 200;

// No view returns every open task: today is ordered by rank, and the backlog deliberately
// excludes anything planned for a later day, so the two together are the closest thing.
const OPEN_VIEWS = ["today", "backlog"] as const;

async function tasksIn(view: (typeof OPEN_VIEWS)[number]): Promise<Task[]> {
  const { data, error } = await api.GET("/v1/tasks", {
    params: { query: { view, limit: PAGE_SIZE } },
  });
  if (error) {
    throw new Error(error.detail ?? "Could not load the tasks.");
  }
  return data.tasks;
}

export interface OpenTasks {
  tasks: Task[];
  isPending: boolean;
  error: Error | null;
}

export function useOpenTasks(enabled: boolean): OpenTasks {
  const { token } = useAuth();

  return useQueries({
    queries: OPEN_VIEWS.map((view) => ({
      queryKey: ["tasks", { view }] as const,
      enabled: enabled && token !== null,
      queryFn: () => tasksIn(view),
    })),
    combine: (results): OpenTasks => ({
      tasks: results
        .flatMap((result) => result.data ?? [])
        .sort((left, right) => right.created_at - left.created_at),
      isPending: results.some((result) => result.isPending),
      error: results.find((result) => result.error)?.error ?? null,
    }),
  });
}
