import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { type Item, type ItemPages, type ItemView, itemsKey } from "./use-items";

export type Processing = components["schemas"]["ItemProcessing"];
export type QuickOutcome = Exclude<Processing["outcome"], "task">;

const UNREACHABLE = "Could not reach the server. The list will refresh in a moment.";

const outcomeMessage: Record<Processing["outcome"], string> = {
  task: "Task created, in the backlog.",
  reference: "Kept as a reference, in the Archive.",
  discarded: "Discarded.",
  done_now: "Marked as done.",
};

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

interface DroppedItem {
  item: Item;
  page: number;
  index: number;
}

async function dropItem(
  client: QueryClient,
  view: ItemView,
  id: string,
): Promise<DroppedItem | undefined> {
  const key = itemsKey(view);
  await client.cancelQueries({ queryKey: key });

  let dropped: DroppedItem | undefined;
  client.setQueryData<ItemPages>(key, (current) => {
    if (current === undefined) {
      return current;
    }
    return {
      ...current,
      pages: current.pages.map((page, pageIndex) => {
        const index = page.items.findIndex((candidate) => candidate.id === id);
        const item = page.items[index];
        if (item !== undefined) {
          dropped = { item, page: pageIndex, index };
        }
        return { ...page, items: page.items.filter((candidate) => candidate.id !== id) };
      }),
    };
  });

  return dropped;
}

// Only the one item goes back, so a change that landed while the request was in flight stays.
function putBack(client: QueryClient, view: ItemView, dropped: DroppedItem | undefined): void {
  if (dropped === undefined) {
    return;
  }

  client.setQueryData<ItemPages>(itemsKey(view), (current) => {
    const page = current?.pages[dropped.page];
    if (current === undefined || page === undefined) {
      return current;
    }
    if (page.items.some((candidate) => candidate.id === dropped.item.id)) {
      return current;
    }

    const items = [...page.items];
    items.splice(Math.min(dropped.index, items.length), 0, dropped.item);
    return {
      ...current,
      pages: current.pages.map((candidate, index) =>
        index === dropped.page ? { ...candidate, items } : candidate,
      ),
    };
  });
}

export function useProcessItem(view: ItemView) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ id, processing }: { id: string; processing: Processing }) =>
      send(
        api.POST("/v1/items/{id}/process", { params: { path: { id } }, body: processing }),
        "The item was not processed.",
      ),
    onMutate: ({ id }) => dropItem(client, view, id),
    onSuccess: (_result, { processing }) => toast(outcomeMessage[processing.outcome]),
    onError: (reason: Error, _variables, dropped) => {
      putBack(client, view, dropped);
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
    mutationFn: (id: string) =>
      send(
        api.POST("/v1/items/{id}/reopen", { params: { path: { id } } }),
        "The item was not reopened.",
      ),
    onSuccess: () => toast("Reopened, and waiting to be processed."),
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: () => client.invalidateQueries({ queryKey: ["items"] }),
  });
}

async function restoreItem(client: QueryClient, id: string, token: string): Promise<void> {
  try {
    await send(
      api.POST("/v1/items/{id}/restore", {
        params: { path: { id } },
        body: { deletion_token: token },
      }),
      "The item was not restored.",
    );
  } catch (reason) {
    toast.error((reason as Error).message, {
      action: { label: "Try again", onClick: () => void restoreItem(client, id, token) },
    });
  } finally {
    await client.invalidateQueries({ queryKey: ["items"] });
  }
}

export function useDeleteItem(view: ItemView) {
  const client = useQueryClient();

  return useMutation({
    // A delete answers 204, so undo has to read the tombstone back for the token it needs.
    mutationFn: async (id: string) => {
      await send(
        api.DELETE("/v1/items/{id}", { params: { path: { id } } }),
        "The item was not deleted.",
      );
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
    onError: (reason: Error, _id, dropped) => {
      putBack(client, view, dropped);
      toast.error(reason.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["items"] }),
  });
}
