import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import { toast } from "sonner";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { invalidateTasks } from "./invalidate";
import type { TaskChanges } from "./use-plan";

// A pane can close on a description the server then refuses, and opening the task again would
// otherwise show the older text the server still has.
const unsavedDescriptions = new Map<string, string>();

export function unsavedDescription(taskId: string): string | undefined {
  return unsavedDescriptions.get(taskId);
}

export interface TaskEdits {
  save: (changes: TaskChanges) => void;
}

// A detail pane saves what you write as you leave each field, and it can be closed mid-save: a
// mutation's callbacks are dropped the moment its observer unmounts, so a half-finished write
// would land with nothing left to refresh the lists. A plain call owns its own ending instead.
// The calls are chained because the repository writes whatever it is given with no version check,
// so two fields left in quick succession would otherwise be free to land in either order.
export function useTaskEdits(taskId: string): TaskEdits {
  const client = useQueryClient();
  const queue = useRef<Promise<void>>(Promise.resolve());

  const save = useMemo(() => {
    function write(changes: TaskChanges) {
      const offer = `task-${taskId}-${Object.keys(changes).join("-")}`;
      queue.current = queue.current.then(async () => {
        try {
          await send(
            api.PATCH("/v1/tasks/{id}", { params: { path: { id: taskId } }, body: changes }),
            "The task was not changed.",
          );
          if (changes.description !== undefined) {
            unsavedDescriptions.delete(taskId);
          }
          toast.dismiss(offer);
        } catch (reason) {
          if (changes.description !== undefined) {
            unsavedDescriptions.set(taskId, changes.description ?? "");
          }
          toast.error((reason as Error).message, {
            id: offer,
            duration: Number.POSITIVE_INFINITY,
            closeButton: true,
            action: { label: "Try again", onClick: () => write(changes) },
          });
        } finally {
          await invalidateTasks(client, taskId);
        }
      });
    }
    return write;
  }, [client, taskId]);

  return { save };
}
