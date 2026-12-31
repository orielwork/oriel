import { type InfiniteData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/features/auth/auth-provider";

export type Task = components["schemas"]["Task"];
export const TASK_VIEWS = ["planned", "backlog", "done", "drafts", "deleted"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];
export type TaskPage = components["schemas"]["TaskList"];
export type TaskPages = InfiniteData<TaskPage, string | null>;

// The picker filters what it holds, so it reads every page, each as large as the route allows.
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

async function everyOpenTask(): Promise<Task[]> {
  const tasks: Task[] = [];
  let cursor: string | null = null;
  do {
    const { data, error }: { data?: TaskPage; error?: { detail?: string } } = await api.GET(
      "/v1/tasks",
      {
        params: {
          query: { view: "open", limit: PAGE_SIZE, ...(cursor === null ? {} : { cursor }) },
        },
      },
    );
    if (data === undefined) {
      throw new Error(error?.detail ?? "Could not load the tasks.");
    }
    tasks.push(...data.tasks);
    cursor = data.next_cursor;
  } while (cursor !== null);
  return tasks;
}

export interface OpenTasks {
  tasks: Task[];
  isPending: boolean;
  error: Error | null;
}

export function useOpenTasks(enabled: boolean): OpenTasks {
  const { token } = useAuth();

  const { data, isPending, error } = useQuery({
    queryKey: ["tasks", { view: "open" }] as const,
    enabled: enabled && token !== null,
    queryFn: everyOpenTask,
  });
  return { tasks: data ?? [], isPending, error };
}
