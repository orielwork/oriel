import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { useWorkspaceChrome } from "@/components/layout/workspace-layout";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useWindowWidth } from "@/hooks/use-window-width";
import { DESKTOP_QUERY } from "@/lib/sidebar-preference";
import { cn } from "@/lib/utils";

// Both halves of a split screen are the same card on the workspace's ground, and so is the single
// pane each one falls back to, so the shell is written once rather than per screen.
export const PANE =
  "flex min-h-0 flex-col overflow-hidden bg-background sm:rounded-xl sm:border md:shadow-sm dark:bg-card";

const MIN_PANE = 380;
const DEFAULT_DETAIL = 420;
const HANDLE = 8;
// Two panes at their floor fit long before the screen is wide enough to read them side by side.
const COMFORT = 100;

export interface SplitPane {
  canSplit: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  detailWidth: number;
  resizing: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
}

function clampDetail(total: number, ratio: number): number {
  return Math.min(Math.max(MIN_PANE, total * ratio), Math.max(MIN_PANE, total - MIN_PANE - HANDLE));
}

export function useSplitPane(): SplitPane {
  const chrome = useWorkspaceChrome();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const windowWidth = useWindowWidth();
  const [ratio, setRatio] = useState(0.42);
  const containerRef = useRef<HTMLDivElement>(null);
  const [total, setTotal] = useState(0);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const [resizing, setResizing] = useState(false);

  const layoutPadding = isDesktop ? 16 : 0;
  const available = windowWidth - (chrome.sidebarDocked ? chrome.sidebarWidth : 0) - layoutPadding;
  const canSplit = isDesktop && available >= MIN_PANE * 2 + HANDLE + COMFORT;

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-observe when the split mounts
  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }
    const update = () => setTotal(element.getBoundingClientRect().width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [canSplit]);

  return {
    canSplit,
    containerRef,
    detailWidth: total > 0 ? clampDetail(total, ratio) : DEFAULT_DETAIL,
    resizing,
    onPointerDown: (event) => {
      event.preventDefault();
      const width = containerRef.current?.getBoundingClientRect().width ?? 0;
      drag.current = { startX: event.clientX, startWidth: clampDetail(width, ratio) };
      setResizing(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event) => {
      const start = drag.current;
      const width = containerRef.current?.getBoundingClientRect().width ?? 0;
      if (start === null || width === 0) {
        return;
      }
      // The detail pane is on the trailing edge, so dragging left widens it.
      const next = start.startWidth - (event.clientX - start.startX);
      setRatio(clampDetail(width, next / width) / width);
    },
    onPointerUp: (event) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      drag.current = null;
      setResizing(false);
    },
  };
}

export function SplitHandle({ split }: { split: SplitPane }) {
  return (
    <div
      aria-hidden
      className="group relative w-2 shrink-0 cursor-col-resize touch-none"
      onPointerDown={split.onPointerDown}
      onPointerMove={split.onPointerMove}
      onPointerUp={split.onPointerUp}
      onPointerCancel={split.onPointerUp}
    >
      <div
        className={cn(
          "absolute inset-y-0 left-1/2 w-px -translate-x-1/2 rounded-full bg-border opacity-0 transition-opacity group-hover:opacity-100",
          split.resizing && "opacity-100",
        )}
      />
    </div>
  );
}
