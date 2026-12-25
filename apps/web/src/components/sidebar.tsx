import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Info,
  ListChecks,
  LogOut,
  type LucideIcon,
  PanelLeft,
  Search,
  Settings as SettingsIcon,
  SquarePen,
} from "lucide-react";
import { type ComponentProps, useRef } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useAuth } from "@/features/auth/auth-provider";
import { useInboxCount } from "@/features/captures/use-inbox-count";
import { useActiveSession } from "@/features/sessions/use-active-session";
import {
  CAPTURE_SHORTCUT,
  SEARCH_SHORTCUT,
  type Shortcut,
  sequenceLabel,
  shortcutLabel,
} from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import {
  activeScreen,
  inboxScreen,
  isScreenActive,
  isViewActive,
  navScreens,
  navViews,
  screenView,
  settingsScreen,
  targetIcon,
  targetLabel,
  targetPath,
  targetShortcut,
  tasksScreen,
  viewPath,
} from "@/routes/screens";
import { SessionBar } from "./session-bar";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

const row = "flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-[13px] font-medium";

function IconAction({
  label,
  icon: Icon,
  href,
  shortcut,
  side = "bottom",
  className,
  ...props
}: ComponentProps<typeof Button> & {
  label: string;
  icon: LucideIcon;
  href?: string | undefined;
  shortcut?: Shortcut | undefined;
  side?: "top" | "right" | "bottom" | "left" | undefined;
}) {
  const glyph = <Icon className="size-4 text-muted-foreground" />;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={className}
          aria-label={label}
          asChild={href !== undefined}
          {...props}
        >
          {href === undefined ? (
            glyph
          ) : (
            <a href={href} target="_blank" rel="noreferrer">
              {glyph}
            </a>
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side} className="flex items-center gap-1.5">
        {label}
        {shortcut ? (
          <kbd className="rounded-sm border border-primary-foreground/25 px-1 font-sans text-[10px] text-primary-foreground/80">
            {shortcutLabel(shortcut)}
          </kbd>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}

function NavRow({
  to,
  label,
  icon: Icon,
  active,
  current = false,
  count,
  shortcut,
  onNavigate,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  current?: boolean | undefined;
  count?: string | undefined;
  shortcut?: string | undefined;
  onNavigate?: (() => void) | undefined;
}) {
  const link = (
    <Link
      to={to}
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
        <kbd className="rounded-sm border border-primary-foreground/25 px-1 font-sans text-[10px] text-primary-foreground/80">
          {sequenceLabel(shortcut)}
        </kbd>
      </TooltipContent>
    </Tooltip>
  );
}

function GroupLabel({ children, className }: { children: string; className?: string }) {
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
  onSearch: () => void;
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
  onSearch,
  onNavigate,
  onMenuOpenChange,
}: SidebarContentProps) {
  const { logout } = useAuth();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const activeView = searchParams.get("view");
  const settings = activeScreen(pathname)?.viewsInSidebar === true;
  const inboxCount = useInboxCount();
  const session = useActiveSession().data;
  const initial = workspaceName.trim().charAt(0).toUpperCase() || "O";
  // A menu item unmounts when selected, so focus has to come back to its caret rather than to
  // the element that was focused when the dialog opened.
  const caret = useRef<HTMLButtonElement | null>(null);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-2">
      <header className="flex items-center gap-0.5">
        <IconAction label={toggleLabel} icon={PanelLeft} onClick={onToggle} />

        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <IconAction label="Search" icon={Search} shortcut={SEARCH_SHORTCUT} onClick={onSearch} />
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
                    aria-label="Capture options"
                    className="-ml-px w-5 rounded-l-none border border-border bg-muted/40 text-foreground hover:bg-muted/60"
                  >
                    <ChevronDown className="size-3 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Capture options</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onCapture(caret.current ?? undefined)}>
                <SquarePen />
                Capture
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onNewTask(caret.current ?? undefined)}>
                <ListChecks />
                New task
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
                to={tasksScreen.path}
                label="Back to Oriel"
                icon={ChevronLeft}
                active={false}
                onNavigate={onNavigate}
              />
              <GroupLabel className="mt-5">Settings</GroupLabel>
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
              {navScreens.map((screen) => (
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
                      {navViews.map((target) => (
                        <NavRow
                          key={targetPath(target)}
                          to={targetPath(target)}
                          label={targetLabel(target)}
                          icon={targetIcon(target)}
                          active={false}
                          current={isViewActive(pathname, activeView, target)}
                          shortcut={targetShortcut(target)}
                          onNavigate={onNavigate}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </nav>

      {session ? (
        <SessionBar
          taskId={session.task_id}
          startedAt={session.started_at}
          state={session.state}
          onNavigate={onNavigate}
        />
      ) : null}

      <footer className="flex items-center gap-0.5">
        <DropdownMenu onOpenChange={onMenuOpenChange}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className={cn(
                row,
                "w-auto min-w-0 max-w-full shrink justify-start gap-2 rounded-lg px-1.5 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              <span
                aria-hidden
                className="flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground/90 text-[10px] font-semibold text-background"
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
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={logout}>
              <LogOut className="size-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <IconAction
          label="About Oriel"
          icon={Info}
          href="https://github.com/orielwork/oriel"
          side="top"
          className="ml-auto"
        />
      </footer>
    </div>
  );
}
