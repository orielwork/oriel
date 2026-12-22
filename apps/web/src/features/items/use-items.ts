import { type InfiniteData, useInfiniteQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/features/auth/auth-provider";

export type Item = components["schemas"]["Item"];
export type ItemView = "inbox" | "archive";
export type ItemPage = components["schemas"]["ItemList"];
export type ItemPages = InfiniteData<ItemPage, string | null>;

export const PAGE_SIZE = 50;

// The API has no reopen for an item that was processed into a task.
const REOPENABLE = ["reference", "discarded", "done_now"];

export function canReopen(item: Pick<Item, "outcome">): boolean {
  return item.outcome !== null && REOPENABLE.includes(item.outcome);
}

export function itemsKey(view: ItemView) {
  return ["items", { view }] as const;
}

export function pagedItems(pages: ItemPages | undefined): Item[] {
  return pages?.pages.flatMap((page) => page.items) ?? [];
}

export function useItems(view: ItemView) {
  const { token } = useAuth();

  return useInfiniteQuery({
    queryKey: itemsKey(view),
    enabled: token !== null,
    initialPageParam: null as string | null,
    getNextPageParam: (page: ItemPage) => page.next_cursor,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await api.GET("/v1/items", {
        params: {
          query: {
            view,
            limit: PAGE_SIZE,
            ...(pageParam === null ? {} : { cursor: pageParam }),
          },
        },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load the items.");
      }
      return data;
    },
  });
}
