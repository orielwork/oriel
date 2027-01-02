import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import { send } from "@/api/send";

export function useEraseActivity() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: () =>
      send(
        api.DELETE("/v1/activity", {}),
        "The activity log was not erased.",
        "No answer from the server, so the activity log may or may not have been erased.",
      ),
    onSuccess: () => toast("Activity log erased."),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: () => client.invalidateQueries({ queryKey: ["activity"] }),
  });
}
