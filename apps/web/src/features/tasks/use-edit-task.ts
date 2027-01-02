import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";
import { api } from "@/api/client";
import { receive } from "@/api/send";
import { invalidateTasks } from "./invalidate";
import type { TaskChanges } from "./use-plan";

// A pane can close on a description that is still on its way, or that the server then refuses, and
// opening the task again would otherwise show the older text the server still has.
const unsavedDescriptions = new Map<string, string>();

export function unsavedDescription(taskId: string): string | undefined {
  return unsavedDescriptions.get(taskId);
}

// Shared by every pane on a task, because one can be closed and opened again mid-save: an older
// save must not clear or overwrite what a newer pane wrote.
const queues = new Map<string, Promise<void>>();
const latest = new Map<string, number>();
let attempts = 0;

/**
 * The server adds to the description it has, so one that is still on its way, or that was refused,
 * has to land first. Left for later, it would overwrite what was added.
 */
export async function saveWaitingDescription(client: QueryClient, taskId: string): Promise<void> {
  const field = `${taskId}.description`;
  const before = queues.get(taskId) ?? Promise.resolve();
  const written = before.then(async () => {
    const waiting = unsavedDescriptions.get(taskId);
    if (waiting === undefined) {
      return;
    }
    const attempt = latest.get(field);
    const task = await receive(
      api.PATCH("/v1/tasks/{id}", {
        params: { path: { id: taskId } },
        body: { description: waiting === "" ? null : waiting },
      }),
      "The task's own description has not saved yet, so nothing was added to it.",
    );
    await client.cancelQueries({ queryKey: ["task", taskId] });
    if (latest.get(field) === attempt) {
      client.setQueryData(["task", taskId], task);
      latest.set(field, ++attempts);
      unsavedDescriptions.delete(taskId);
      toast.dismiss(`task-${taskId}-description`);
    }
  });
  // A refusal stops the addition, and must not stop the saves queued behind it.
  queues.set(
    taskId,
    written.catch(() => {}),
  );
  await written;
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

  const save = useMemo(() => {
    function write(changes: TaskChanges) {
      const attempt = ++attempts;
      for (const field of Object.keys(changes)) {
        latest.set(`${taskId}.${field}`, attempt);
      }
      const current = (): TaskChanges =>
        Object.fromEntries(
          Object.entries(changes).filter(([field]) => latest.get(`${taskId}.${field}`) === attempt),
        );
      if (changes.description !== undefined) {
        unsavedDescriptions.set(taskId, changes.description ?? "");
      }

      const offer = `task-${taskId}-${Object.keys(changes).join("-")}`;
      const before = queues.get(taskId) ?? Promise.resolve();
      const written = before.then(async () => {
        try {
          const task = await receive(
            api.PATCH("/v1/tasks/{id}", { params: { path: { id: taskId } }, body: changes }),
            "The task was not changed.",
          );
          const landed = current();
          if (landed.description !== undefined) {
            // A closed pane is not refetched until it opens again, on whatever is cached. A read that
            // started before this save would put the older text back there.
            await client.cancelQueries({ queryKey: ["task", taskId] });
            client.setQueryData(["task", taskId], task);
            unsavedDescriptions.delete(taskId);
          }
          if (Object.keys(landed).length > 0) {
            toast.dismiss(offer);
          }
        } catch (reason) {
          if (Object.keys(current()).length === 0) {
            return;
          }
          toast.error((reason as Error).message, {
            id: offer,
            duration: Number.POSITIVE_INFINITY,
            closeButton: true,
            action: {
              label: "Try again",
              onClick: () => {
                const left = current();
                if (Object.keys(left).length > 0) {
                  write(left);
                }
              },
            },
          });
        } finally {
          void invalidateTasks(client, taskId);
        }
      });
      queues.set(taskId, written);
    }
    return write;
  }, [client, taskId]);

  return { save };
}
