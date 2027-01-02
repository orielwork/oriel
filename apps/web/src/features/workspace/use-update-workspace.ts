import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { receive } from "@/api/send";

type WorkspaceChanges = components["schemas"]["WorkspaceChanges"];

const READ_BY_LISTS = [
  "time_zone",
  "day_start_hour",
  "older_after_days",
  "purge_after_days",
] as const satisfies (keyof WorkspaceChanges)[];

export function useUpdateWorkspace() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (changes: WorkspaceChanges) =>
      receive(
        api.PATCH("/v1/workspace", { body: changes }),
        "The setting did not save.",
        "Could not reach the server. The setting did not save.",
      ),
    // The answer is the whole workspace, so the cache takes it rather than asking again: the
    // screen is showing exactly the fields that just came back.
    onSuccess: (workspace, changes) => {
      client.setQueryData(["workspace"], workspace);
      // Which day it is, and what counts as old, decide what nearly every list holds.
      if (READ_BY_LISTS.some((field) => field in changes)) {
        void client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "workspace" });
      }
    },
    onError: (reason: Error) => toast.error(reason.message),
  });
}
