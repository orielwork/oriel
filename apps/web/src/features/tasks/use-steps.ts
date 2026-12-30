import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { type Answer, send } from "@/api/send";
import { useAuth } from "@/features/auth/auth-provider";
import { type Position, reorderById } from "@/lib/reorder";
import { invalidateTasks } from "./invalidate";

export type Step = components["schemas"]["Step"];

export function stepsKey(taskId: string, deleted = false) {
  return deleted ? (["steps", taskId, { deleted }] as const) : (["steps", taskId] as const);
}

// Polled only where the screen stays open on one task's steps and another client can move them
// under it, which is the session. A list you are reading rather than working from asks once.
export function useSteps(taskId: string, pollMs?: number, deleted = false) {
  const { token } = useAuth();

  return useQuery({
    queryKey: stepsKey(taskId, deleted),
    enabled: token !== null,
    refetchInterval: pollMs ?? false,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/tasks/{id}/steps", {
        params: {
          path: { id: taskId },
          ...(deleted ? { query: { deleted: "true" as const } } : {}),
        },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load the steps.");
      }
      return data.steps;
    },
  });
}

// Adding a step can revive a done task and completing one moves the next action, so a step
// change refreshes the task lists as well as the step list.
function useStepMutation<T>(taskId: string, run: (input: T) => Promise<Answer>, refused: string) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (input: T) => send(run(input), refused),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: stepsKey(taskId) });
      await invalidateTasks(client, taskId);
    },
  });
}

export function useAddStep(taskId: string) {
  return useStepMutation<string>(
    taskId,
    (content) =>
      api.POST("/v1/tasks/{id}/steps", {
        params: { path: { id: taskId } },
        body: { content },
      }),
    "The step was not added.",
  );
}

export function useEditStep(taskId: string) {
  return useStepMutation<{ id: string; content: string }>(
    taskId,
    ({ id, content }) =>
      api.PATCH("/v1/tasks/{id}/steps/{step_id}", {
        params: { path: { id: taskId, step_id: id } },
        body: { content },
      }),
    "The step was not changed.",
  );
}

export function useStepCompletion(taskId: string) {
  return useStepMutation<{ id: string; done: boolean }>(
    taskId,
    ({ id, done }) =>
      done
        ? api.POST("/v1/tasks/{id}/steps/{step_id}/complete", {
            params: { path: { id: taskId, step_id: id } },
          })
        : api.POST("/v1/tasks/{id}/steps/{step_id}/uncomplete", {
            params: { path: { id: taskId, step_id: id } },
          }),
    "The step was not changed.",
  );
}

export function useDeleteStep(taskId: string) {
  return useStepMutation<string>(
    taskId,
    (id) =>
      api.DELETE("/v1/tasks/{id}/steps/{step_id}", {
        params: { path: { id: taskId, step_id: id } },
      }),
    "The step was not deleted.",
  );
}

export function useMoveStep(taskId: string) {
  const client = useQueryClient();

  const mutation = useMutation({
    mutationFn: ({
      id,
      position,
    }: {
      id: string;
      position: Position;
      previous: Step[] | undefined;
    }) =>
      send(
        api.PATCH("/v1/tasks/{id}/steps/{step_id}", {
          params: { path: { id: taskId, step_id: id } },
          body: { position },
        }),
        "The step was not moved.",
      ),
    onError: (reason: Error, { previous }) => {
      if (previous !== undefined) {
        client.setQueryData(stepsKey(taskId), previous);
      }
      toast.error(reason.message);
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: stepsKey(taskId) });
      await invalidateTasks(client, taskId);
    },
  });

  // Applied in the same commit the drop happens in, for the reason `useMoveTask` spells out.
  return (id: string, position: Position) => {
    const previous = client.getQueryData<Step[]>(stepsKey(taskId));
    client.setQueryData<Step[]>(stepsKey(taskId), (current) =>
      current === undefined ? current : reorderById(current, id, position),
    );
    mutation.mutate({ id, position, previous });
  };
}
