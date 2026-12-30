import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { receive } from "@/api/send";
import { invalidateTasks } from "@/features/tasks/invalidate";
import { formatDay } from "@/lib/time";

export type CloseResult = components["schemas"]["CloseResult"];

export interface DayClose {
  // Every open task the day still holds. They are named only when the close is moving them,
  // because the endpoint returns to the backlog exactly what the body leaves out.
  ids: string[];
  moveTo: string | null;
}

function closedMessage(result: CloseResult, moveTo: string | null): string {
  const parts: string[] = [];
  if (result.tasks_carried > 0 && moveTo !== null) {
    parts.push(`${result.tasks_carried} moved to ${formatDay(moveTo)}`);
  }
  if (result.tasks_returned > 0) {
    parts.push(`${result.tasks_returned} back in the backlog`);
  }
  return parts.length === 0 ? "Day closed." : `Day closed. ${parts.join(", ")}.`;
}

// One request for the whole day, and what it does not name goes back to the backlog: the
// division is the endpoint's own, so moving what is left is a list of ids and returning it is
// the absence of one.
export function useCloseDay() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ ids, moveTo }: DayClose) =>
      receive<CloseResult>(
        api.POST("/v1/close", {
          body: {
            tasks: moveTo === null ? [] : ids.map((id) => ({ id, planned_for: moveTo })),
          },
        }),
        "The day was not closed.",
      ),
    onSuccess: (result, { moveTo }) => toast(closedMessage(result, moveTo)),
    onError: (reason: Error) => toast.error(reason.message),
    // The close runs the clean-up and the purge as well, which moves `last_purged_at` and can
    // take capture payloads with it.
    onSettled: async () => {
      await Promise.all([
        invalidateTasks(client),
        client.invalidateQueries({ queryKey: ["captures"] }),
        client.invalidateQueries({ queryKey: ["planned-days"] }),
        client.invalidateQueries({ queryKey: ["workspace"] }),
      ]);
    },
  });
}
