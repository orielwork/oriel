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

// Planning writes the day, the order and the cue and nothing else, so one mutation carries all
// three. Rank is never sent: the client says where, and the server generates the index.
export function usePlanTask() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: TaskChanges; told?: string }) =>
      send(
        api.PATCH("/v1/tasks/{id}", { params: { path: { id } }, body: changes }),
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
      await client.invalidateQueries({ queryKey: ["task"] });
    },
  });
}
