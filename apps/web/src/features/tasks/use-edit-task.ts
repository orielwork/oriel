import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";
import { toast } from "sonner";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { invalidateTasks } from "./invalidate";
import type { TaskChanges } from "./use-plan";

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

  const save = useCallback(
    (changes: TaskChanges) => {
      queue.current = queue.current.then(async () => {
        try {
          await send(
            api.PATCH("/v1/tasks/{id}", { params: { path: { id: taskId } }, body: changes }),
            "The task was not changed.",
          );
        } catch (reason) {
          toast.error((reason as Error).message);
        } finally {
          await invalidateTasks(client, taskId);
        }
      });
    },
    [client, taskId],
  );

  return { save };
}
