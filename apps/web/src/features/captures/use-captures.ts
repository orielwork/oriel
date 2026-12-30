import { type InfiniteData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/features/auth/auth-provider";

export type Capture = components["schemas"]["Capture"];
export const CAPTURE_VIEWS = ["inbox", "older", "processed", "deleted"] as const;
export type CaptureView = (typeof CAPTURE_VIEWS)[number];
export type CapturePage = components["schemas"]["CaptureList"];
export type CapturePages = InfiniteData<CapturePage, string | null>;

export const PAGE_SIZE = 50;

export function canReopen(capture: Pick<Capture, "processed_at">): boolean {
  return capture.processed_at !== null;
}

export function capturesKey(view: CaptureView) {
  return ["captures", { view }] as const;
}

export function pagedCaptures(pages: CapturePages | undefined): Capture[] {
  return pages?.pages.flatMap((page) => page.captures) ?? [];
}

// Whether there is anything to clear is asked of one row rather than of the page the Processed
// view would load, because the Inbox is usually not showing that list at all. The key sits under
// `captures`, so every write that already refreshes the lists refreshes this too. Unknown is not
// the same as none: while it is in flight the answer is undefined and the control stays live.
export function useHasProcessed(): boolean | undefined {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["captures", { probe: "processed" }] as const,
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/captures", {
        params: { query: { view: "processed", limit: 1 } },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load the captures.");
      }
      return data.captures.length > 0;
    },
  }).data;
}

// A caller that only needs the rows under some condition says so rather than reading them always:
// the trash knows both kinds' actions and shows one kind's list, and the kind it is not showing
// must not be fetched for the sake of a menu.
export function useCaptures(view: CaptureView, enabled = true) {
  const { token } = useAuth();

  return useInfiniteQuery({
    queryKey: capturesKey(view),
    enabled: token !== null && enabled,
    initialPageParam: null as string | null,
    getNextPageParam: (page: CapturePage) => page.next_cursor,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await api.GET("/v1/captures", {
        params: {
          query: {
            view,
            limit: PAGE_SIZE,
            ...(pageParam === null ? {} : { cursor: pageParam }),
          },
        },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load the captures.");
      }
      return data;
    },
  });
}
