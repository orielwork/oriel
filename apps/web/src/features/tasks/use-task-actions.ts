import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { invalidateTasks } from "./invalidate";
import { type Task, type TaskPages, tasksKey } from "./use-tasks";

type StatusAction = "complete" | "drop" | "reopen" | "promote";

const refusals: Record<StatusAction, string> = {
  complete: "The task was not completed.",
  drop: "The task was not dropped.",
  reopen: "The task was not reopened.",
  promote: "The task was not promoted.",
};

// Completing moves a task between views rather than out of the world, so the lists all refresh
// instead of the row being dropped from the one it was in.
const told: Record<StatusAction, string> = {
  complete: "Task completed.",
  drop: "Task dropped.",
  reopen: "Task reopened.",
  promote: "Draft promoted.",
};

// Spelled out rather than built from the action, so a wrong path is a type error.
function statusCall(action: StatusAction, id: string) {
  const request = { params: { path: { id } } };
  switch (action) {
    case "complete":
      return api.POST("/v1/tasks/{id}/complete", request);
    case "drop":
      return api.POST("/v1/tasks/{id}/drop", request);
    case "reopen":
      return api.POST("/v1/tasks/{id}/reopen", request);
    case "promote":
      return api.POST("/v1/tasks/{id}/promote", request);
  }
}

export function useTaskStatus() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: StatusAction }) =>
      send(statusCall(action, id), refusals[action]),
    onSuccess: (_result, { action }) => toast(told[action]),
    onError: (reason: Error) => toast.error(reason.message),
    // The open task detail holds its own cache entry, which would otherwise keep showing the
    // status the row has just changed until it went stale on its own.
    onSettled: async (_result, _error, { id }) => {
      await invalidateTasks(client, id);
    },
  });
}

interface DroppedTask {
  task: Task;
  page: number;
  index: number;
}

async function dropTask(client: QueryClient, id: string): Promise<DroppedTask | undefined> {
  const key = tasksKey("deleted");
  await client.cancelQueries({ queryKey: key });

  let dropped: DroppedTask | undefined;
  client.setQueryData<TaskPages>(key, (current) => {
    if (current === undefined) {
      return current;
    }
    return {
      ...current,
      pages: current.pages.map((page, pageIndex) => {
        const index = page.tasks.findIndex((candidate) => candidate.id === id);
        const task = page.tasks[index];
        if (task !== undefined) {
          dropped = { task, page: pageIndex, index };
        }
        return { ...page, tasks: page.tasks.filter((candidate) => candidate.id !== id) };
      }),
    };
  });

  return dropped;
}

// Only the one task goes back, so a change that landed while the request was in flight stays.
function putTaskBack(client: QueryClient, dropped: DroppedTask | undefined): void {
  if (dropped === undefined) {
    return;
  }

  client.setQueryData<TaskPages>(tasksKey("deleted"), (current) => {
    const page = current?.pages[dropped.page];
    if (current === undefined || page === undefined) {
      return current;
    }
    if (page.tasks.some((candidate) => candidate.id === dropped.task.id)) {
      return current;
    }

    const tasks = [...page.tasks];
    tasks.splice(Math.min(dropped.index, tasks.length), 0, dropped.task);
    return {
      ...current,
      pages: current.pages.map((candidate, index) =>
        index === dropped.page ? { ...candidate, tasks } : candidate,
      ),
    };
  });
}

// The trash restores by picking a row, so it sends no token: the id identifies the record, and
// the task's sessions come back with it. The row leaves the trash before the request answers,
// because the list it is leaving is the only place the action is visible.
export function useRestoreTask() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.POST("/v1/tasks/{id}/restore", { params: { path: { id } } }),
        "The task was not restored.",
      ),
    onMutate: (id) => dropTask(client, id),
    onSuccess: () => toast("Task restored."),
    onError: (reason: Error, _id, dropped) => {
      putTaskBack(client, dropped);
      toast.error(reason.message);
    },
    onSettled: async (_result, _error, id) => {
      await invalidateTasks(client, id);
    },
  });
}

// Nothing is retained, so there is no undo to offer: the steps and sessions go with it.
export function useDeleteTaskPermanently() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.DELETE("/v1/tasks/{id}/permanent", { params: { path: { id } } }),
        "The task was not deleted.",
      ),
    onMutate: (id) => dropTask(client, id),
    onSuccess: () => toast("Task deleted permanently."),
    onError: (reason: Error, _id, dropped) => {
      putTaskBack(client, dropped);
      toast.error(reason.message);
    },
    onSettled: async (_result, _error, id) => {
      await invalidateTasks(client, id);
    },
  });
}
