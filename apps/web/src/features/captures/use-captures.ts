import { type InfiniteData, useInfiniteQuery } from "@tanstack/react-query";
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

export function useCaptures(view: CaptureView) {
  const { token } = useAuth();

  return useInfiniteQuery({
    queryKey: capturesKey(view),
    enabled: token !== null,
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
