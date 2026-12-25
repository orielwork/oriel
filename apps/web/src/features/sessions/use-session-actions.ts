import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { send } from "@/api/send";
import { invalidateTasks } from "@/features/tasks/invalidate";
import { ACTIVE_SESSION_KEY } from "./use-active-session";

export type SessionEventInput = components["schemas"]["SessionEventInput"];

const UNREACHABLE = "Could not reach the server. The session will refresh in a moment.";

const refusals: Record<SessionEventInput["type"], string> = {
  interrupt: "The interruption was not recorded.",
  break: "The break did not start.",
  resume: "The session did not resume.",
  end: "The session was not ended.",
};

// Ending can complete the task and a break changes what the bar reads, so every event refreshes
// the running session and the task lists rather than only the one the caller happens to watch.
function useSessionRefresh(taskId?: string) {
  const client = useQueryClient();

  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ACTIVE_SESSION_KEY }),
      invalidateTasks(client, taskId),
    ]);
  };
}

export function useSessionEvent(sessionId: string, taskId: string) {
  const refresh = useSessionRefresh(taskId);

  return useMutation({
    mutationFn: (body: SessionEventInput) =>
      send(
        api.POST("/v1/sessions/{id}/events", {
          params: { path: { id: sessionId } },
          body,
        }),
        refusals[body.type],
        UNREACHABLE,
      ),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: refresh,
  });
}

export function useStartSession() {
  const refresh = useSessionRefresh();

  return useMutation({
    mutationFn: (taskId: string) =>
      send(
        api.POST("/v1/sessions", { body: { task_id: taskId } }),
        "The session did not start.",
        UNREACHABLE,
      ),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: refresh,
  });
}
