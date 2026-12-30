import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { eachOf, report } from "@/features/selection/bulk-run";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { formatDay } from "@/lib/time";
import { invalidateTasks } from "./invalidate";

type Call = (id: string) => Promise<void>;

const complete: Call = (id) =>
  send(
    api.POST("/v1/tasks/{id}/complete", { params: { path: { id } } }),
    "The task was not completed.",
  );

const drop: Call = (id) =>
  send(
    api.POST("/v1/tasks/{id}/drop", { params: { path: { id } } }),
    "The task was not cancelled.",
  );

const unplan: Call = (id) =>
  send(
    api.PATCH("/v1/tasks/{id}", { params: { path: { id } }, body: { planned_for: null } }),
    "The task was not taken off the day.",
  );

const reopen: Call = (id) =>
  send(
    api.POST("/v1/tasks/{id}/reopen", { params: { path: { id } } }),
    "The task was not reopened.",
  );

const promote: Call = (id) =>
  send(
    api.POST("/v1/tasks/{id}/promote", { params: { path: { id } } }),
    "The task was not promoted.",
  );

const restore: Call = (id) =>
  send(
    api.POST("/v1/tasks/{id}/restore", { params: { path: { id } } }),
    "The task was not restored.",
  );

const trash: Call = (id) =>
  send(api.DELETE("/v1/tasks/{id}", { params: { path: { id } } }), "The task was not deleted.");

const forever: Call = (id) =>
  send(
    api.DELETE("/v1/tasks/{id}/permanent", { params: { path: { id } } }),
    "The task was not deleted.",
  );

function useTaskBulk(call: Call, verb: string, undo?: Call) {
  const client = useQueryClient();
  const refresh = () => invalidateTasks(client);

  return useMutation({
    mutationFn: (ids: string[]) => eachOf(ids, call),
    onSuccess: (outcome, ids) =>
      report(outcome, {
        word: "task",
        verb,
        undo:
          undo === undefined
            ? undefined
            : () => {
                void eachOf(ids, undo).then(refresh);
              },
      }),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: refresh,
  });
}

export function useCompleteSelected() {
  return useTaskBulk(complete, "completed", reopen);
}

// The API's word is dropped and the screen's is cancelled, because what the status records is a
// decision not to do the task at all.
export function useDropSelected() {
  return useTaskBulk(drop, "cancelled", reopen);
}

// Taking a group off a day is the other half of giving one a day, and the toast says where they
// went rather than that something changed.
export function useUnplanSelected() {
  return useTaskBulk(unplan, "put back in the backlog");
}

// Reopening is not undone in one word: a reopened task was either done or cancelled, and the
// toast cannot say which row was which.
export function useReopenSelectedTasks() {
  return useTaskBulk(reopen, "reopened");
}

export function usePromoteSelected() {
  return useTaskBulk(promote, "promoted");
}

export function useTrashSelectedTasks() {
  return useTaskBulk(trash, "moved to the trash", restore);
}

export function useRestoreSelectedTasks() {
  return useTaskBulk(restore, "restored");
}

export function useDeleteSelectedTasksPermanently() {
  return useTaskBulk(forever, "deleted for good");
}

// Each task joins the end of the day it is given, which is the one-task row action repeated:
// deciding an order is what the day's own list is for. The day is today when the bar's own action
// sent it and any day when the picker did. The bar says moved rather than planned because a held
// group is usually both: some of it has a day already and some of it has none.
export function usePlanSelectedForDay() {
  const client = useQueryClient();
  const today = useWorkspace().data?.current_day;

  return useMutation({
    mutationFn: ({ ids, day }: { ids: string[]; day: string }) =>
      eachOf(ids, (id) =>
        send(
          api.PATCH("/v1/tasks/{id}", {
            params: { path: { id } },
            body: { planned_for: day, position: "end" },
          }),
          "The task was not moved.",
        ),
      ),
    onSuccess: (outcome, { day }) =>
      report(outcome, {
        word: "task",
        verb: day === today ? "moved to today" : `moved to ${formatDay(day)}`,
      }),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: () => invalidateTasks(client),
  });
}
