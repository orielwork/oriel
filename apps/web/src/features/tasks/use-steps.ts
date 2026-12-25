import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/features/auth/auth-provider";
import { invalidateTasks } from "./invalidate";

export type Step = components["schemas"]["Step"];

const UNREACHABLE = "Could not reach the server. The list will refresh in a moment.";

async function send(
  call: Promise<{ error?: { detail?: string } | undefined }>,
  refused: string,
): Promise<void> {
  let answer: { error?: { detail?: string } | undefined };
  try {
    answer = await call;
  } catch {
    throw new Error(UNREACHABLE);
  }
  if (answer.error) {
    throw new Error(answer.error.detail ?? refused);
  }
}

export function stepsKey(taskId: string) {
  return ["steps", taskId] as const;
}

// Polled only where the screen stays open on one task's steps and another client can move them
// under it, which is the session. A list you are reading rather than working from asks once.
export function useSteps(taskId: string, pollMs?: number) {
  const { token } = useAuth();

  return useQuery({
    queryKey: stepsKey(taskId),
    enabled: token !== null,
    refetchInterval: pollMs ?? false,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/tasks/{id}/steps", {
        params: { path: { id: taskId } },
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
function useStepMutation<T>(
  taskId: string,
  run: (input: T) => Promise<{ error?: { detail?: string } | undefined }>,
  refused: string,
) {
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
