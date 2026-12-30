import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { type Position, reorderById } from "@/lib/reorder";
import { formatDay } from "@/lib/time";
import { invalidateTasks } from "./invalidate";
import { type Task, type TaskPages, type TaskView, tasksKey } from "./use-tasks";

type StatusAction = "complete" | "drop" | "reopen" | "promote";

const refusals: Record<StatusAction, string> = {
  complete: "The task was not completed.",
  drop: "The task was not cancelled.",
  reopen: "The task was not reopened.",
  promote: "The task was not promoted.",
};

// Completing moves a task between views rather than out of the world, so the lists all refresh
// instead of the row being dropped from the one it was in.
// The screen says cancelled where the API says dropped: what the status records is a decision
// not to do the task at all, and dropped read like taking it off the day.
const told: Record<StatusAction, string> = {
  complete: "Task completed.",
  drop: "Task cancelled.",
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

// Giving a task a day from its row: it joins the end of whatever day it is given, because
// deciding an order is what the day's own list is for. The day is today when the row's own
// action sent it and any day when the picker did, so the toast has to read the workspace to know
// which of the two it is naming. It also says whether the task was given a day or moved off one,
// because those are different acts and the control that starts them is the same.
export function usePlanTaskForDay() {
  const client = useQueryClient();
  const today = useWorkspace().data?.current_day;

  return useMutation({
    mutationFn: ({ id, day }: { id: string; day: string; moved?: boolean }) =>
      send(
        api.PATCH("/v1/tasks/{id}", {
          params: { path: { id } },
          body: { planned_for: day, position: "end" },
        }),
        "The task was not moved.",
      ),
    onSuccess: (_result, { day, moved = false }) => {
      const named = day === today ? "today" : formatDay(day);
      toast(moved ? `Moved to ${named}.` : `Planned for ${named}.`);
    },
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: async (_result, _error, { id }) => {
      await invalidateTasks(client, id);
    },
  });
}

// The order of a day is the planner's subject, and this is that one move made from the row it
// belongs to. The server places a task against a neighbour rather than at an index, so the list
// the row is read in is the list it is ordered in.
export function useMoveTask(view: TaskView, date?: string | undefined) {
  const client = useQueryClient();

  const mutation = useMutation({
    mutationFn: ({ id, position }: MoveTask) =>
      send(
        api.PATCH("/v1/tasks/{id}", { params: { path: { id } }, body: { position } }),
        "The task was not moved.",
      ),
    onError: (reason: Error, { previous }) => {
      if (previous !== undefined) {
        client.setQueryData(tasksKey(view, date), previous);
      }
      toast.error(reason.message);
    },
    onSettled: async (_result, _error, { id }) => {
      await invalidateTasks(client, id);
    },
  });

  // The reorder is applied here rather than in the mutation's own `onMutate`, which runs a
  // microtask later: dnd-kit compensates for a list changing under a drop only when the change
  // lands in the same commit, and a tick late the row snaps back before the correction arrives.
  return (id: string, position: Position) => {
    const key = tasksKey(view, date);
    const previous = client.getQueryData<TaskPages>(key);
    // The pages are re-cut at the same lengths they came in at, so a reorder that crosses a page
    // boundary does not change how many rows each page holds.
    client.setQueryData<TaskPages>(key, (current) => {
      if (current === undefined) {
        return current;
      }
      const moved = reorderById(
        current.pages.flatMap((page) => page.tasks),
        id,
        position,
      );
      let at = 0;
      return {
        ...current,
        pages: current.pages.map((page) => {
          const tasks = moved.slice(at, at + page.tasks.length);
          at += page.tasks.length;
          return { ...page, tasks };
        }),
      };
    });
    mutation.mutate({ id, position, previous });
  };
}

// Taking a task off a day is the other half of planning it for one, and it says where the task
// went rather than only that something happened.
export function useUnplanTask() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.PATCH("/v1/tasks/{id}", { params: { path: { id } }, body: { planned_for: null } }),
        "The task was not changed.",
      ),
    onSuccess: () => toast("Back in the backlog."),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: async (_result, _error, id) => {
      await invalidateTasks(client, id);
    },
  });
}

export function useSetCue() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ id, trigger }: { id: string; trigger: string | null }) =>
      send(
        api.PATCH("/v1/tasks/{id}", { params: { path: { id } }, body: { trigger } }),
        "The cue was not saved.",
      ),
    onSuccess: (_result, { trigger }) => toast(trigger === null ? "Cue cleared." : "Cue saved."),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: async (_result, _error, { id }) => {
      await invalidateTasks(client, id);
    },
  });
}

interface MoveTask {
  id: string;
  position: Position;
  previous: TaskPages | undefined;
}

interface DroppedTask {
  task: Task;
  page: number;
  index: number;
}

async function dropTask(
  client: QueryClient,
  view: TaskView,
  id: string,
): Promise<DroppedTask | undefined> {
  const key = tasksKey(view);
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
function putTaskBack(client: QueryClient, view: TaskView, dropped: DroppedTask | undefined): void {
  if (dropped === undefined) {
    return;
  }

  client.setQueryData<TaskPages>(tasksKey(view), (current) => {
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

async function restoreTask(client: QueryClient, id: string): Promise<void> {
  try {
    await send(
      api.POST("/v1/tasks/{id}/restore", { params: { path: { id } } }),
      "The task was not restored.",
    );
  } catch (reason) {
    toast.error((reason as Error).message, {
      action: { label: "Try again", onClick: () => void restoreTask(client, id) },
    });
  } finally {
    await invalidateTasks(client, id);
  }
}

// The steps and sessions go to the trash with the task, and the restore needs no token, so the
// undo is the id the caller already holds.
export function useDeleteTask(view: TaskView) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(api.DELETE("/v1/tasks/{id}", { params: { path: { id } } }), "The task was not deleted."),
    onMutate: (id) => dropTask(client, view, id),
    onSuccess: (_result, id) =>
      toast("Task deleted.", {
        action: { label: "Undo", onClick: () => void restoreTask(client, id) },
      }),
    onError: (reason: Error, _id, dropped) => {
      putTaskBack(client, view, dropped);
      toast.error(reason.message);
    },
    onSettled: async (_result, _error, id) => {
      await invalidateTasks(client, id);
    },
  });
}

// The trash restores by picking a row, so it sends no token: the id identifies the record, and
// the task's sessions come back with it. The row leaves the trash before the request answers,
// because the list it is leaving is the only place the action is visible.
export function useRestoreTask(view: TaskView = "deleted") {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.POST("/v1/tasks/{id}/restore", { params: { path: { id } } }),
        "The task was not restored.",
      ),
    onMutate: (id) => dropTask(client, view, id),
    onSuccess: () => toast("Task restored."),
    onError: (reason: Error, _id, dropped) => {
      putTaskBack(client, view, dropped);
      toast.error(reason.message);
    },
    onSettled: async (_result, _error, id) => {
      await invalidateTasks(client, id);
    },
  });
}

// Nothing is retained, so there is no undo to offer: the steps and sessions go with it.
export function useDeleteTaskPermanently(view: TaskView = "deleted") {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      send(
        api.DELETE("/v1/tasks/{id}/permanent", { params: { path: { id } } }),
        "The task was not deleted.",
      ),
    onMutate: (id) => dropTask(client, view, id),
    onSuccess: () => toast("Task deleted permanently."),
    onError: (reason: Error, _id, dropped) => {
      putTaskBack(client, view, dropped);
      toast.error(reason.message);
    },
    onSettled: async (_result, _error, id) => {
      await invalidateTasks(client, id);
    },
  });
}
