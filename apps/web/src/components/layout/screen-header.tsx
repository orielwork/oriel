import { ChevronRight, Ellipsis, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { type Screen, type ScreenView, viewPath } from "@/routes/screens";

function ViewTabs({ screen, active }: { screen: Screen; active: string | undefined }) {
  return (
    <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
      {screen.views?.map((view) => {
        const current = view.value === active;

        return (
          <Link
            key={view.value}
            to={viewPath(screen, view)}
            replace
            aria-current={current ? "page" : undefined}
            className={cn(
              "rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              current
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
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
  count?: string | undefined;
  toggle?: ReactNode;
  onAction: () => void;
  onQuickActions: () => void;
}

export function ScreenHeader({
  screen,
  crumb,
  title,
  view,
  count,
  toggle,
  onAction,
  onQuickActions,
}: ScreenHeaderProps) {
  const tabs = screen?.views !== undefined && screen.viewsInSidebar !== true;

  return (
    <div className="flex shrink-0 flex-col border-b">
      <div className="flex h-11 items-center gap-2 px-2">
        {toggle}
        {crumb ? (
          <div className="flex min-w-0 shrink items-center gap-0.5 text-[13px]">
            <Link
              to={crumb.path}
              className="truncate rounded-md px-1 py-0.5 font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {crumb.label}
            </Link>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
          </div>
        ) : null}
        {title ? (
          <h1 className="min-w-0 shrink-0 truncate px-1 text-[13px] font-medium text-foreground">
            {title}
          </h1>
        ) : null}
        {count ? (
          <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
            {count}
          </span>
        ) : null}

        {screen?.action ? (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0"
                  aria-label="Quick actions"
                  onClick={onQuickActions}
                >
                  <Ellipsis className="size-4 text-muted-foreground" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Quick actions</TooltipContent>
            </Tooltip>
            <Button variant="outline" size="sm" className="ml-auto shrink-0" onClick={onAction}>
              <Plus className="size-4" />
              {screen.action}
            </Button>
          </>
        ) : null}
      </div>

      {tabs && screen ? (
        <div className="flex h-10 items-center gap-2 border-t px-2">
          <ViewTabs screen={screen} active={view?.value} />
        </div>
      ) : null}
    </div>
  );
}
