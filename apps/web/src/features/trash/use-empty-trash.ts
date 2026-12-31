import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { receive } from "@/api/send";

type Emptied = components["schemas"]["TrashEmptied"];

function emptiedMessage({ captures, tasks }: Emptied): string {
  const parts: string[] = [];
  if (captures > 0) parts.push(`${captures} capture${captures === 1 ? "" : "s"}`);
  if (tasks > 0) parts.push(`${tasks} task${tasks === 1 ? "" : "s"}`);
  if (parts.length === 0) {
    return "The trash was already empty.";
  }
  return `${parts.join(" and ")} deleted for good.`;
}

// One bounded request the server owns, not a loop over rows: a client loop would have to answer
// what the user is told when the ninth of twelve fails, and would move the resync marker twelve
// times. The sessions it also removes are not counted out loud, because they went with the
// tasks they belonged to and were never rows of their own here.
export function useEmptyTrash() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: () =>
      receive<Emptied>(api.POST("/v1/trash/empty", {}), "The trash was not emptied."),
    onSuccess: (emptied) => toast(emptiedMessage(emptied)),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["captures"] }),
        client.invalidateQueries({ queryKey: ["tasks"] }),
        client.invalidateQueries({ queryKey: ["task"] }),
        client.invalidateQueries({ queryKey: ["workspace"] }),
      ]);
    },
  });
}
