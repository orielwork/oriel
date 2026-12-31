import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { receive } from "@/api/send";

type WorkspaceChanges = components["schemas"]["WorkspaceChanges"];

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
    onSuccess: (workspace) => client.setQueryData(["workspace"], workspace),
    onError: (reason: Error) => toast.error(reason.message),
  });
}
