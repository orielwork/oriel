import { PanelLeft } from "lucide-react";
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Outlet, useLocation, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ErrorBoundary } from "@/components/error-boundary";
import { SidebarContent } from "@/components/sidebar";
import { Button } from "@/components/ui/button";
import { CaptureDialog } from "@/features/captures/capture-dialog";
import { useInboxCount } from "@/features/captures/use-inbox-count";
import { CommandPalette } from "@/features/command-palette/command-palette";
import { TaskDialog } from "@/features/tasks/task-dialog";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { useExitDelay } from "@/hooks/use-exit-delay";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSequence } from "@/hooks/use-sequence";
import { useShortcut } from "@/hooks/use-shortcut";
import { CAPTURE_SHORTCUT, SEARCH_SHORTCUT, SEQUENCE_PREFIX } from "@/lib/shortcuts";
import {
  clampSidebarWidth,
  DESKTOP_QUERY,
  DRAWER_MAX_WIDTH,
  MIN_SIDEBAR_WIDTH,
  readSidebarPreference,
  type SidebarPreference,
  writeSidebarPreference,
} from "@/lib/sidebar-preference";
import { cn } from "@/lib/utils";
import {
  activeScreen,
  inboxScreen,
  parentScreen,
  screenView,
  sequenceTargets,
} from "@/routes/screens";
import { ScreenHeader } from "./screen-header";

const COLLAPSE_DRAG_SLACK = 32;
const REVEAL_CLOSE_MS = 120;
const DRAWER_EXIT_MS = 220;
const SIDEBAR_TRANSITION =
  "transition-[inset,translate,border-radius,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]";

interface ResizeState {
  startX: number;
  startWidth: number;
}

export function WorkspaceLayout({ children }: { children?: ReactNode }) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [preference, setPreference] = useState<SidebarPreference>(readSidebarPreference);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const resize = useRef<ResizeState | null>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const revealTimer = useRef<number | null>(null);
  const revealHeld = useRef(false);
  const { collapsed, width, viewsOpen } = preference;
  const navigate = useNavigate();

  const docked = isDesktop && !collapsed;
  const floating = isDesktop && collapsed;
  const visible = docked || (isDesktop ? revealed : drawerOpen);

  const workspace = useWorkspace();
  const inboxCount = useInboxCount();
  const workspaceName = workspace.data?.name ?? "Workspace";
  const location = useLocation();
  const current = activeScreen(location.pathname);
  const parent = parentScreen(current);
  const [searchParams] = useSearchParams();
  const activeView = current ? screenView(current, searchParams.get("view")) : undefined;
  const section = current?.viewsInSidebar === true ? activeView : undefined;
  const crumb = parent ?? (section ? current : undefined);

  const { isError: workspaceFailed, refetch: refetchWorkspace } = workspace;
  useEffect(() => {
    if (!workspaceFailed) {
      return;
    }
    const id = toast.error("Could not load the workspace.", {
      action: { label: "Retry", onClick: () => refetchWorkspace() },
      duration: Number.POSITIVE_INFINITY,
    });
    return () => {
      toast.dismiss(id);
    };
  }, [workspaceFailed, refetchWorkspace]);

  useEffect(() => {
    writeSidebarPreference(preference);
  }, [preference]);

  useEffect(
    () => () => {
      if (revealTimer.current !== null) {
        window.clearTimeout(revealTimer.current);
      }
    },
    [],
  );

  const update = useCallback(
    (patch: Partial<SidebarPreference>) => setPreference((current) => ({ ...current, ...patch })),
    [],
  );

  const closeReveal = useCallback(() => {
    if (revealTimer.current !== null) {
      window.clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
    revealHeld.current = false;
    setRevealed(false);
  }, []);

  const openReveal = useCallback(() => {
    if (revealTimer.current !== null) {
      window.clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
    setRevealed(true);
  }, []);

  const closeRevealSoon = useCallback(() => {
    if (revealHeld.current) {
      return;
    }
    if (revealTimer.current !== null) {
      window.clearTimeout(revealTimer.current);
    }
    revealTimer.current = window.setTimeout(() => {
      revealTimer.current = null;
      if (!revealHeld.current) {
        setRevealed(false);
      }
    }, REVEAL_CLOSE_MS);
  }, []);

  const openSidebar = () => {
    closeReveal();
    if (isDesktop) {
      update({ collapsed: false });
    } else {
      setDrawerOpen(true);
    }
  };

  const closeSidebar = () => {
    closeReveal();
    if (isDesktop) {
      update({ collapsed: true });
    } else {
      setDrawerOpen(false);
    }
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resize.current = { startX: event.clientX, startWidth: width };
    setResizing(true);
  };

  const moveResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = resize.current;
    if (!state) {
      return;
    }

    const next = state.startWidth + (event.clientX - state.startX);
    if (next < MIN_SIDEBAR_WIDTH - COLLAPSE_DRAG_SLACK) {
      resize.current = null;
      setResizing(false);
      update({ collapsed: true });
      return;
    }
    update({ width: clampSidebarWidth(next) });
  };

  const endResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    resize.current = null;
    setResizing(false);
  };

  const drawerMounted = useExitDelay(!isDesktop && drawerOpen, DRAWER_EXIT_MS);
  const [capturing, setCapturing] = useState(false);
  const [composingTask, setComposingTask] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  useFocusTrap(
    sidebarRef,
    !isDesktop && drawerOpen && !capturing && !composingTask && !paletteOpen,
    closeSidebar,
  );
  const dialogFrom = useRef<HTMLElement | null>(null);
  const rememberOrigin = (origin?: HTMLElement) => {
    dialogFrom.current =
      origin ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  };
  const capture = (origin?: HTMLElement) => {
    rememberOrigin(origin);
    setCapturing(true);
  };
  // Radix runs its own close focus first, so the restore waits a turn to win.
  const closeDialog = (setOpen: (open: boolean) => void, open: boolean) => {
    setOpen(open);
    if (!open) {
      const target = dialogFrom.current;
      window.setTimeout(() => {
        if (target instanceof HTMLElement) {
          target.focus();
        }
      }, 0);
    }
  };
  const closeCapture = (open: boolean) => closeDialog(setCapturing, open);
  const closeTask = (open: boolean) => closeDialog(setComposingTask, open);
  const closePalette = (open: boolean) => closeDialog(setPaletteOpen, open);
  const onInbox = current?.path === inboxScreen.path;
  const search = (origin?: HTMLElement) => {
    rememberOrigin(origin);
    setDrawerOpen(false);
    setPaletteOpen(true);
  };
  const newTask = (origin?: HTMLElement) => {
    rememberOrigin(origin);
    setComposingTask(true);
  };
  const quickActions = () => toast("Filters and bulk actions arrive with a later slice.");
  useShortcut(CAPTURE_SHORTCUT, capture);
  useShortcut(SEARCH_SHORTCUT, search);
  useSequence(
    SEQUENCE_PREFIX,
    Object.fromEntries(
      sequenceTargets.map(({ key, to }) => [
        key,
        () => {
          setDrawerOpen(false);
          navigate(to);
        },
      ]),
    ),
    !capturing,
  );

  return (
    <div className="relative h-svh overflow-hidden bg-sidebar">
      <aside
        ref={sidebarRef}
        inert={!visible}
        aria-hidden={!visible || undefined}
        style={{ width: isDesktop ? width : `min(100vw, ${DRAWER_MAX_WIDTH}px)` }}
        className={cn(
          "absolute z-50 overflow-hidden border bg-sidebar",
          SIDEBAR_TRANSITION,
          docked && "inset-y-0 left-0 rounded-none border-transparent shadow-none",
          floating && "inset-y-2 left-2 rounded-xl shadow-lg",
          !isDesktop &&
            "inset-y-0 left-0 rounded-r-xl shadow-xl [@media(width<=330px)]:rounded-none",
          !visible && (floating ? "-translate-x-[calc(100%+0.5rem)]" : "-translate-x-full"),
        )}
        onPointerEnter={floating ? openReveal : undefined}
        onPointerLeave={floating ? closeRevealSoon : undefined}
      >
        <SidebarContent
          workspaceName={workspaceName}
          pending={workspace.isPending}
          onToggle={docked || !isDesktop ? closeSidebar : openSidebar}
          toggleLabel={docked || !isDesktop ? "Close sidebar" : "Open sidebar"}
          viewsOpen={viewsOpen}
          onViewsOpenChange={(open) => update({ viewsOpen: open })}
          onCapture={capture}
          onNewTask={newTask}
          onSearch={search}
          onNavigate={isDesktop ? closeReveal : closeSidebar}
          onMenuOpenChange={(open) => {
            revealHeld.current = open;
            if (!open) {
              closeRevealSoon();
            }
          }}
        />
      </aside>

      {isDesktop && collapsed ? (
        <div
          aria-hidden
          className="absolute inset-y-0 left-0 z-30 w-3"
          onPointerEnter={openReveal}
          onPointerLeave={closeRevealSoon}
        />
      ) : null}

      {docked ? (
        <div
          aria-hidden
          style={{ left: width }}
          className="group absolute inset-y-0 z-50 w-2 -translate-x-1/2 cursor-col-resize touch-none"
          onPointerDown={startResize}
          onPointerMove={moveResize}
          onPointerUp={endResize}
          onPointerCancel={endResize}
        >
          <div
            className={cn(
              "absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border opacity-0 transition-opacity duration-150 group-hover:opacity-100",
              resizing && "opacity-100",
            )}
          />
        </div>
      ) : null}

      {drawerMounted ? (
        <button
          type="button"
          aria-label="Dismiss sidebar"
          onClick={closeSidebar}
          className={cn(
            "absolute inset-0 z-40 bg-black/40 transition-opacity duration-200",
            drawerOpen ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        />
      ) : null}

      <CaptureDialog open={capturing} onOpenChange={closeCapture} />
      <TaskDialog open={composingTask} onOpenChange={closeTask} />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={closePalette}
        onNavigate={(path) => {
          setDrawerOpen(false);
          navigate(path);
        }}
      />

      <div
        style={{ marginLeft: docked ? width : 0 }}
        className={cn(
          "relative z-10 flex h-full min-w-0 flex-col sm:p-2",
          !resizing && "transition-[margin] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]",
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background sm:rounded-xl sm:border md:shadow-sm dark:bg-card">
          <ScreenHeader
            screen={current}
            crumb={crumb}
            title={section?.label ?? current?.label}
            view={activeView}
            count={onInbox && activeView?.value === "inbox" ? inboxCount : undefined}
            onAction={onInbox ? capture : newTask}
            onCapture={!isDesktop ? capture : undefined}
            onNewTask={!isDesktop ? newTask : undefined}
            onQuickActions={quickActions}
            toggle={
              docked ? null : (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Open sidebar"
                  onClick={openSidebar}
                  onPointerEnter={isDesktop ? openReveal : undefined}
                  onPointerLeave={isDesktop ? closeRevealSoon : undefined}
                >
                  <PanelLeft className="size-4 text-muted-foreground" />
                </Button>
              )
            }
          />

          <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <div
              key={location.pathname}
              className="flex min-h-0 flex-1 animate-in flex-col duration-150 ease-out fade-in"
            >
              <ErrorBoundary variant="workspace">{children ?? <Outlet />}</ErrorBoundary>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
