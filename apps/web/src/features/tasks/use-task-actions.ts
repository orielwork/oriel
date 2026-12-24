import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";

const UNREACHABLE = "Could not reach the server. The list will refresh in a moment.";

// A rejected request answers nothing, so it cannot claim the server refused the change.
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
      await client.invalidateQueries({ queryKey: ["tasks"] });
      await client.invalidateQueries({ queryKey: ["task", id] });
    },
  });
}
