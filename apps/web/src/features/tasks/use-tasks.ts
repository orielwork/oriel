import { type InfiniteData, useInfiniteQuery, useQueries } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/features/auth/auth-provider";

export type Task = components["schemas"]["Task"];
export const TASK_VIEWS = ["planned", "backlog", "done", "drafts", "deleted"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];
export type TaskPage = components["schemas"]["TaskList"];
export type TaskPages = InfiniteData<TaskPage, string | null>;

// The picker filters what it holds, so it reads the route's whole page rather than paging.
const PAGE_SIZE = 200;

const LIST_PAGE_SIZE = 50;

// The date is part of the key, or one day's list would be served under another once a day
// other than the default is asked for.
export function tasksKey(view: TaskView, date?: string) {
  return ["tasks", { view, date: date ?? null }] as const;
}

export function pagedTasks(pages: TaskPages | undefined): Task[] {
  return pages?.pages.flatMap((page) => page.tasks) ?? [];
}

export function useTasks(view: TaskView, date?: string, enabled = true) {
  const { token } = useAuth();

  return useInfiniteQuery({
    queryKey: tasksKey(view, date),
    enabled: token !== null && enabled,
    initialPageParam: null as string | null,
    getNextPageParam: (page: TaskPage) => page.next_cursor,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await api.GET("/v1/tasks", {
        params: {
          query: {
            view,
            limit: LIST_PAGE_SIZE,
            ...(date === undefined ? {} : { date }),
            ...(pageParam === null ? {} : { cursor: pageParam }),
          },
        },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load the tasks.");
      }
      return data;
    },
  });
}

// No view returns every open task: planned is ordered by rank, and the backlog deliberately
// excludes anything planned for a later day, so the two together are the closest thing.
const OPEN_VIEWS = ["planned", "backlog"] as const;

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
