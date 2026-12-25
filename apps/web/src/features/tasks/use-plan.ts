import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";

export type TaskChanges = components["schemas"]["TaskChanges"];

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

// A calendar date, and a real one: "2026-02-31" parses as March and would plan the wrong day.
export function isCalendarDate(value: string | null): value is string {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// Scoped by task id, which makes TanStack run one task's writes in series. The cue saves on both
// Enter and blur, so two quick edits could otherwise land out of order and the older one would
// win: the repository writes whatever it is given with no version check behind it.
export function usePlanTask(taskId: string) {
  const client = useQueryClient();

  return useMutation({
    scope: { id: `plan-${taskId}` },
    mutationFn: ({ changes }: { changes: TaskChanges; told?: string }) =>
      send(
        api.PATCH("/v1/tasks/{id}", { params: { path: { id: taskId } }, body: changes }),
        "The task was not changed.",
      ),
    onSuccess: (_result, { told }) => {
      if (told !== undefined) {
        toast(told);
      }
    },
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: ["tasks"] });
      await client.invalidateQueries({ queryKey: ["task", taskId] });
    },
  });
}
