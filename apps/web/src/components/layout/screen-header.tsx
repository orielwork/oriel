import { ChevronDown, ChevronRight, ListChecks, Plus, SquarePen } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CAPTURE_SHORTCUT, NEW_TASK_SHORTCUT, shortcutLabel } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { type Screen, type ScreenView, viewPath } from "@/routes/screens";

function ViewTabs({ screen, active }: { screen: Screen; active: string | undefined }) {
  return (
    <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
      {screen.views?.map((view) => {
        const current = view.value === active;
        const deleted = view.value === "deleted";

        return (
          <Link
            key={view.value}
            to={viewPath(screen, view)}
            replace
            aria-current={current ? "page" : undefined}
            className={cn(
              "rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              deleted
                ? current
                  ? "border-destructive/30 bg-destructive/10 text-destructive"
                  : "border-destructive/20 bg-destructive/5 text-destructive/70 hover:bg-destructive/10 hover:text-destructive"
                : current
                  ? "border-border bg-muted text-foreground"
                  : "border-border bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground",
            )}
          >
            {view.label}
          </Link>
        );
      })}
    </div>
  );
}

interface ScreenHeaderProps {
  screen: Screen | undefined;
  crumb: Screen | undefined;
  title: string | undefined;
  view: ScreenView | undefined;
  toggle?: ReactNode;
  titleAction?: ReactNode;
  headerActions?: ReactNode;
  tabRow?: ReactNode;
  onAction: () => void;
  onCapture?: ((origin?: HTMLElement) => void) | undefined;
  onNewTask?: ((origin?: HTMLElement) => void) | undefined;
}

export function ScreenHeader({
  screen,
  crumb,
  title,
  view,
  toggle,
  titleAction,
  headerActions,
  tabRow,
  onAction,
  onCapture,
  onNewTask,
}: ScreenHeaderProps) {
  const tabs = screen?.views !== undefined && screen.viewsInSidebar !== true;
  // The rule under the title is the second row's own top border, so a header with no second row
  // has to draw it, or the screen opens with nothing between the chrome and the content.
  const secondRow = Boolean(tabRow) || (tabs && screen !== undefined);
  // A menu item unmounts when selected, so focus has to come back to its caret rather than to
  // the element that was focused when the dialog opened.
  const caret = useRef<HTMLButtonElement | null>(null);

  return (
    <div className="flex shrink-0 flex-col">
      <div className={cn("flex h-11 items-center gap-2 px-2", !secondRow && "border-b")}>
        {toggle}
        {crumb ? (
          // A landmark of its own, because the screen it points back at is usually also a row in
          // the sidebar, and the two links are not the same thing to anyone navigating by them.
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 shrink items-center gap-0.5 text-[0.8125rem]"
          >
            <Link
              to={crumb.path}
              className="truncate rounded-md px-1 py-0.5 font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {crumb.label}
            </Link>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
          </nav>
        ) : null}
        {title ? (
          <h1 className="min-w-0 shrink truncate px-1 text-[0.8125rem] font-medium text-foreground">
            {title}
          </h1>
        ) : null}
        {titleAction}

        <div className="ml-auto flex min-w-0 shrink items-center gap-2">
          {headerActions}
          {onCapture && screen?.action === undefined ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0"
                  aria-label="Capture"
                  onClick={() => onCapture?.()}
                >
                  <SquarePen className="size-4 text-muted-foreground" />
                </Button>
              </TooltipTrigger>
              <TooltipContent className="flex items-center gap-1.5">
                Capture
                <kbd className="rounded-sm border border-primary-foreground/25 px-1 font-sans text-[0.625rem] text-primary-foreground/80">
                  {shortcutLabel(CAPTURE_SHORTCUT)}
                </kbd>
              </TooltipContent>
            </Tooltip>
          ) : null}
          {screen?.action ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 gap-1.5 px-2 text-xs font-normal text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={onAction}
            >
              <Plus className="size-3.5" />
              {screen.action}
            </Button>
          ) : null}
          {/* The phone has no sidebar to carry the split control, so the header carries it: the
              action beside it never asks a question, and the caret is where the other kind
              lives. */}
          {onCapture && onNewTask ? (
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      ref={caret}
                      variant="ghost"
                      size="icon-sm"
                      className="w-6 shrink-0"
                      aria-label="Create options"
                    >
                      <ChevronDown className="size-3 text-muted-foreground" />
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>Create options</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onCapture(caret.current ?? undefined)}>
                  <SquarePen />
                  Capture
                  <DropdownMenuShortcut>{shortcutLabel(CAPTURE_SHORTCUT)}</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onNewTask(caret.current ?? undefined)}>
                  <ListChecks />
                  New task
                  <DropdownMenuShortcut>{shortcutLabel(NEW_TASK_SHORTCUT)}</DropdownMenuShortcut>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {/* The keys are what make the swap a swap: without them React reuses the one row element
          and whatever takes it over arrives with no transition at all. */}
      {tabRow ? (
        <div
          key="row-mode"
          className="flex h-[49px] animate-in items-center gap-2 border-t px-2 duration-200 ease-out fade-in"
        >
          {tabRow}
        </div>
      ) : tabs && screen ? (
        <div
          key="row-tabs"
          className="flex h-[49px] animate-in items-center gap-2 border-t px-2 duration-200 ease-out fade-in"
        >
          <ViewTabs screen={screen} active={view?.value} />
        </div>
      ) : null}
    </div>
  );
}
