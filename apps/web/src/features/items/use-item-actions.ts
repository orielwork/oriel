import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { type ItemPages, type ItemView, itemsKey } from "./use-items";

export type Processing = components["schemas"]["ItemProcessing"];
export type QuickOutcome = Exclude<Processing["outcome"], "task">;

const outcomeMessage: Record<Processing["outcome"], string> = {
  task: "Task created.",
  reference: "Kept as a reference, in the Archive.",
  discarded: "Discarded.",
  done_now: "Marked as done.",
};

async function dropItem(
  client: QueryClient,
  view: ItemView,
  id: string,
): Promise<ItemPages | undefined> {
  const key = itemsKey(view);
  await client.cancelQueries({ queryKey: key });
  const previous = client.getQueryData<ItemPages>(key);

  client.setQueryData<ItemPages>(key, (current) =>
    current === undefined
      ? current
      : {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: page.items.filter((item) => item.id !== id),
          })),
        },
  );

  return previous;
}

function rollback(client: QueryClient, view: ItemView, previous: ItemPages | undefined): void {
  if (previous !== undefined) {
    client.setQueryData(itemsKey(view), previous);
  }
}

export function useProcessItem(view: ItemView) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, processing }: { id: string; processing: Processing }) => {
      const { error } = await api.POST("/v1/items/{id}/process", {
        params: { path: { id } },
        body: processing,
      });
      if (error) {
        throw new Error(error.detail ?? "The item was not processed.");
      }
    },
    onMutate: ({ id }) => dropItem(client, view, id),
    onSuccess: (_result, { processing }) => toast(outcomeMessage[processing.outcome]),
    onError: (reason: Error, _variables, previous) => {
      rollback(client, view, previous);
      toast.error(reason.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["items"] }),
  });
}

// A reopened item lands back in the inbox only if it is younger than the archive cutoff, so
// which list it belongs to is the server's answer to give: no optimistic move here.
export function useReopenItem() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.POST("/v1/items/{id}/reopen", { params: { path: { id } } });
      if (error) {
        throw new Error(error.detail ?? "The item was not reopened.");
      }
    },
    onSuccess: () => toast("Reopened, and waiting to be processed."),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: () => client.invalidateQueries({ queryKey: ["items"] }),
  });
}

async function restoreItem(client: QueryClient, id: string, token: string): Promise<void> {
  try {
    const { error } = await api.POST("/v1/items/{id}/restore", {
      params: { path: { id } },
      body: { deletion_token: token },
    });
    if (error) {
      toast.error(error.detail ?? "The item was not restored.");
      return;
    }
  } catch {
    toast.error("The item was not restored.");
    return;
  }
  await client.invalidateQueries({ queryKey: ["items"] });
}

export function useDeleteItem(view: ItemView) {
  const client = useQueryClient();

  return useMutation({
    // A delete answers 204, so undo has to read the tombstone back for the token it needs.
    mutationFn: async (id: string) => {
      const { error } = await api.DELETE("/v1/items/{id}", { params: { path: { id } } });
      if (error) {
        throw new Error(error.detail ?? "The item was not deleted.");
      }
      try {
        const tombstone = await api.GET("/v1/items/{id}", {
          params: { path: { id }, query: { deleted: "true" } },
        });
        return tombstone.data?.deletion_token ?? null;
      } catch {
        return null;
      }
    },
    onMutate: (id) => dropItem(client, view, id),
    onSuccess: (token, id) =>
      token === null
        ? toast("Item deleted. Undo is not available.")
        : toast("Item deleted.", {
            action: { label: "Undo", onClick: () => void restoreItem(client, id, token) },
          }),
    onError: (reason: Error, _id, previous) => {
      rollback(client, view, previous);
      toast.error(reason.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["items"] }),
  });
}
