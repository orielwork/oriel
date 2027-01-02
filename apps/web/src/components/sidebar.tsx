import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CodeXml,
  Info,
  ListChecks,
  LogOut,
  type LucideIcon,
  PanelLeft,
  Settings as SettingsIcon,
  SquarePen,
} from "lucide-react";
import { type ComponentProps, useRef } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { useInboxCount } from "@/features/captures/use-inbox-count";
import { usePreferences } from "@/lib/preferences";
import {
  CAPTURE_SHORTCUT,
  NEW_TASK_SHORTCUT,
  type Shortcut,
  sequenceLabel,
  shortcutLabel,
} from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import {
  activeScreen,
  homePath,
  inboxScreen,
  isScreenActive,
  isShown,
  isViewActive,
  navScreens,
  navViews,
  screenView,
  settingsScreen,
  targetIcon,
  targetLabel,
  targetPath,
  targetShortcut,
  viewPath,
} from "@/routes/screens";

import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

const row = "flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-[0.8125rem] font-medium";

function IconAction({
  label,
  icon: Icon,
  shortcut,
  side = "bottom",
  className,
  ...props
}: ComponentProps<typeof Button> & {
  label: string;
  icon: LucideIcon;
  shortcut?: Shortcut | undefined;
  side?: "top" | "right" | "bottom" | "left" | undefined;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" className={className} aria-label={label} {...props}>
          <Icon className="size-4 text-muted-foreground" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side} className="flex items-center gap-1.5">
        {label}
        {shortcut ? (
          <kbd className="rounded-sm border border-primary-foreground/25 px-1 font-sans text-[0.625rem] text-primary-foreground/80">
            {shortcutLabel(shortcut)}
          </kbd>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}

export function NavRow({
  to,
  label,
  icon: Icon,
  active,
  current = false,
  count,
  shortcut,
  replace = false,
  onNavigate,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  current?: boolean | undefined;
  count?: string | undefined;
  shortcut?: string | undefined;
  replace?: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  const link = (
    <Link
      to={to}
      replace={replace}
      onClick={onNavigate}
      aria-current={active || current ? "page" : undefined}
      aria-label={count ? `${label}, ${count} unprocessed` : undefined}
      className={cn(
        row,
        "text-sidebar-foreground/70 outline-none transition-colors duration-100 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
        current && "text-sidebar-accent-foreground [&>svg]:text-current",
        active && "bg-sidebar-accent text-sidebar-accent-foreground [&>svg]:text-current",
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count ? (
        <span aria-hidden className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {count}
        </span>
      ) : null}
    </Link>
  );

  if (shortcut === undefined) {
    return link;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" className="flex items-center gap-1.5">
        {label}
        <kbd className="rounded-sm border border-primary-foreground/25 px-1 font-sans text-[0.625rem] text-primary-foreground/80">
          {sequenceLabel(shortcut)}
        </kbd>
      </TooltipContent>
    </Tooltip>
  );
}

export function GroupLabel({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("px-2 pb-1 text-xs font-medium text-muted-foreground", className)}>
      {children}
    </div>
  );
}

interface SidebarContentProps {
  workspaceName: string;
  pending?: boolean | undefined;
  onToggle: () => void;
  toggleLabel: string;
  viewsOpen: boolean;
  onViewsOpenChange: (open: boolean) => void;
  onCapture: (origin?: HTMLElement) => void;
  onNewTask: (origin?: HTMLElement) => void;
  onNavigate?: (() => void) | undefined;
  onMenuOpenChange?: ((open: boolean) => void) | undefined;
}

export function SidebarContent({
  workspaceName,
  pending = false,
  onToggle,
  toggleLabel,
  viewsOpen,
  onViewsOpenChange,
  onCapture,
  onNewTask,
  onNavigate,
  onMenuOpenChange,
}: SidebarContentProps) {
  const { logout } = useAuth();
  const preferences = usePreferences();
  const shownScreens = navScreens.filter((screen) => isShown({ screen }, preferences.hiddenRows));
  const shownViews = navViews.filter((target) => isShown(target, preferences.hiddenRows));
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const activeView = searchParams.get("view");
  const settings = activeScreen(pathname)?.viewsInSidebar === true;
  const inboxCount = useInboxCount();
  const initial = workspaceName.trim().charAt(0).toUpperCase() || "O";
  // A menu item unmounts when selected, so focus has to come back to its caret rather than to
  // the element that was focused when the dialog opened.
  const caret = useRef<HTMLButtonElement | null>(null);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-2">
      <header className="flex items-center gap-0.5">
        <IconAction label={toggleLabel} icon={PanelLeft} onClick={onToggle} />

        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {/* The button captures and nothing else, because capture is meant to take seconds and
              involve no decisions. Choosing a task instead is a decision, so it lives behind the
              caret where it costs a deliberate second click. */}
          <IconAction
            label="Capture"
            icon={SquarePen}
            shortcut={CAPTURE_SHORTCUT}
            onClick={() => onCapture()}
            className="rounded-r-none border border-border bg-muted/40 text-foreground hover:bg-muted/60"
          />
          <DropdownMenu onOpenChange={onMenuOpenChange}>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    ref={caret}
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Create options"
                    className="-ml-px w-5 rounded-l-none border border-border bg-muted/40 text-foreground hover:bg-muted/60"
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
        </div>
      </header>

      <nav aria-label="Screens" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div
          key={settings ? "settings" : "screens"}
          className={cn(
            "flex animate-in flex-col gap-0.5 duration-150 ease-out fade-in",
            settings ? "slide-in-from-right-2" : "slide-in-from-left-2",
          )}
        >
          {settings ? (
            <>
              <NavRow
                to={homePath(preferences.home)}
                label="Back to Oriel"
                icon={ChevronLeft}
                active={false}
                onNavigate={onNavigate}
              />
              <GroupLabel className="mt-5">Preferences</GroupLabel>
              {(settingsScreen.views ?? []).map((view) => (
                <NavRow
                  key={view.value}
                  to={viewPath(settingsScreen, view)}
                  label={view.label}
                  icon={view.icon ?? SettingsIcon}
                  active={screenView(settingsScreen, activeView)?.value === view.value}
                  onNavigate={onNavigate}
                />
              ))}
            </>
          ) : (
            <>
              {shownScreens.map((screen) => (
                <NavRow
                  key={screen.path}
                  to={screen.path}
                  label={screen.label}
                  icon={screen.icon}
                  active={isScreenActive(pathname, screen)}
                  count={screen.path === inboxScreen.path ? inboxCount : undefined}
                  shortcut={screen.shortcut}
                  onNavigate={onNavigate}
                />
              ))}

              {shownViews.length === 0 ? null : (
                <div className="mt-5 flex flex-col gap-0.5">
                  <button
                    type="button"
                    aria-expanded={viewsOpen}
                    onClick={() => onViewsOpenChange(!viewsOpen)}
                    className="group flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    <span>Views</span>
                    <ChevronRight
                      aria-hidden
                      className={cn(
                        "size-3 opacity-0 transition-[transform,opacity] duration-200 group-hover:opacity-100 group-focus-visible:opacity-100",
                        viewsOpen && "rotate-90",
                      )}
                    />
                  </button>
                  <div
                    className={cn(
                      "grid transition-[grid-template-rows] duration-200 ease-out",
                      viewsOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                    )}
                  >
                    <div inert={!viewsOpen} className="overflow-hidden">
                      <div className="flex flex-col gap-0.5">
                        {shownViews.map((target) => (
                          <NavRow
                            key={targetPath(target)}
                            to={targetPath(target)}
                            label={targetLabel(target)}
                            icon={targetIcon(target)}
                            active={isViewActive(pathname, activeView, target)}
                            shortcut={targetShortcut(target)}
                            onNavigate={onNavigate}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </nav>

      <footer className="flex items-center gap-0.5">
        <DropdownMenu onOpenChange={onMenuOpenChange}>
          <DropdownMenuTrigger asChild>
            <Button
              data-workspace-menu
              variant="ghost"
              className={cn(
                row,
                "w-auto min-w-0 max-w-full shrink justify-start gap-2 rounded-full px-2.5 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              <span
                aria-hidden
                className="flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground/90 text-[0.625rem] font-semibold text-background"
              >
                {initial}
              </span>
              {pending ? (
                <span
                  aria-hidden
                  className="h-3 w-24 animate-pulse rounded-sm bg-muted-foreground/20"
                />
              ) : (
                <span className="min-w-0 truncate text-left">{workspaceName}</span>
              )}
              <ChevronUp className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuItem asChild>
              <Link to={settingsScreen.path} onClick={onNavigate}>
                <SettingsIcon className="size-4" />
                {settingsScreen.label}
                {settingsScreen.shortcut ? (
                  <DropdownMenuShortcut>
                    {sequenceLabel(settingsScreen.shortcut)}
                  </DropdownMenuShortcut>
                ) : null}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={logout}>
              <LogOut className="size-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu onOpenChange={onMenuOpenChange}>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="About Oriel" className="ml-auto">
                  <Info className="size-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="top">About Oriel</TooltipContent>
          </Tooltip>
          <DropdownMenuContent side="top" align="end">
            <DropdownMenuItem asChild>
              <a href="https://orielwork.mintlify.site" target="_blank" rel="noreferrer">
                <BookOpen />
                Documentation
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href="https://github.com/orielwork/oriel" target="_blank" rel="noreferrer">
                <CodeXml />
                GitHub
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </footer>
    </div>
  );
}
