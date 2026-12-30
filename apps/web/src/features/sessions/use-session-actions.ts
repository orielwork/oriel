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
  checkin: "The check-in was not recorded, so focus is still not counting.",
  end: "The session was not ended.",
};

// An interruption carrying a note writes a capture, so the inbox and its count are affected by
// the write as much as the session is. Settled rather than successful, because a request that
// answered nothing may still have been the one that created it.
function wrote(body: SessionEventInput): boolean {
  return body.type === "interrupt" && body.note !== undefined;
}

export function useSessionEvent(sessionId: string, taskId: string) {
  const client = useQueryClient();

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
    onSettled: async (_data, _error, body) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ACTIVE_SESSION_KEY }),
        invalidateTasks(client, taskId),
        ...(wrote(body) ? [client.invalidateQueries({ queryKey: ["captures"] })] : []),
      ]);
    },
  });
}

export function useStartSession() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (taskId: string) =>
      send(
        api.POST("/v1/sessions", { body: { task_id: taskId } }),
        "The session did not start.",
        UNREACHABLE,
      ),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ACTIVE_SESSION_KEY }),
        invalidateTasks(client),
      ]);
    },
  });
}
