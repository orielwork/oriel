import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { eachOf, report } from "@/features/selection/bulk-run";

type Call = (id: string) => Promise<void>;

const dismiss: Call = (id) =>
  send(
    api.POST("/v1/captures/{id}/process", { params: { path: { id } }, body: { tasks: [] } }),
    "The capture was not dismissed.",
  );

const reopen: Call = (id) =>
  send(
    api.POST("/v1/captures/{id}/reopen", { params: { path: { id } } }),
    "The capture was not reopened.",
  );

const restore: Call = (id) =>
  send(
    api.POST("/v1/captures/{id}/restore", { params: { path: { id } } }),
    "The capture was not restored.",
  );

const trash: Call = (id) =>
  send(
    api.DELETE("/v1/captures/{id}", { params: { path: { id } } }),
    "The capture was not deleted.",
  );

const forever: Call = (id) =>
  send(
    api.DELETE("/v1/captures/{id}/permanent", { params: { path: { id } } }),
    "The capture was not deleted.",
  );

function useCaptureBulk(call: Call, verb: string, undo?: Call) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["captures"] });

  return useMutation({
    mutationFn: (ids: string[]) => eachOf(ids, call),
    onSuccess: (outcome, ids) =>
      report(outcome, {
        word: "capture",
        verb,
        undo:
          undo === undefined
            ? undefined
            : () => {
                void eachOf(ids, undo).then(refresh);
              },
      }),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: refresh,
  });
}

export function useDismissSelected() {
  return useCaptureBulk(dismiss, "dismissed", reopen);
}

export function useReopenSelected() {
  return useCaptureBulk(reopen, "reopened", dismiss);
}

export function useTrashSelectedCaptures() {
  return useCaptureBulk(trash, "moved to the trash", restore);
}

export function useRestoreSelectedCaptures() {
  return useCaptureBulk(restore, "restored");
}

// Nothing is retained, so there is no undo to offer.
export function useDeleteSelectedCapturesPermanently() {
  return useCaptureBulk(forever, "deleted for good");
}
