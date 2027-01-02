import {
  Activity,
  Archive,
  ChartColumn,
  Check,
  CircleCheck,
  Inbox,
  ListChecks,
  ListTodo,
  type LucideIcon,
  Palette,
  PenLine,
  Settings,
  Settings2,
  SlidersHorizontal,
  Timer,
  Trash2,
} from "lucide-react";

export interface ScreenView {
  value: string;
  label: string;
  summary: string;
  icon?: LucideIcon | undefined;
  shortcut?: string;
}

export interface Screen {
  path: string;
  label: string;
  headerTitle?: string;
  icon: LucideIcon;
  summary: string;
  views?: ScreenView[];
  parent?: string;
  viewsInSidebar?: boolean;
  shortcut?: string;
  action?: string;
  frameless?: boolean;
}

export const inboxScreen: Screen = {
  path: "/inbox",
  label: "Inbox",
  headerTitle: "Capture",
  icon: Inbox,
  summary: "Capture anything, then process the oldest first.",
  shortcut: "i",
  action: "New capture",
  frameless: true,
  views: [
    {
      value: "inbox",
      label: "Inbox",
      summary: "Capture anything, then process the oldest first.",
    },
    {
      value: "older",
      label: "Older",
      summary: "Captures that aged out of the inbox, with the same actions.",
      icon: Archive,
      shortcut: "o",
    },
    {
      value: "processed",
      label: "Processed",
      summary: "What you have already dealt with, newest first.",
      icon: Check,
      shortcut: "c",
    },
  ],
};

export const tasksScreen: Screen = {
  path: "/tasks",
  label: "Planned",
  headerTitle: "Tasks",
  icon: ListChecks,
  summary: "The day's tasks, in the order you plan to do them.",
  shortcut: "t",
  action: "New task",
  frameless: true,
  views: [
    {
      value: "planned",
      label: "Planned",
      summary: "The day's tasks, in the order you plan to do them.",
    },
    {
      value: "backlog",
      label: "Backlog",
      summary: "Open tasks waiting for a day, newest first.",
      icon: ListTodo,
      shortcut: "b",
    },
    {
      value: "done",
      label: "Done",
      summary: "Tasks you have finished or cancelled.",
      icon: CircleCheck,
      shortcut: "d",
    },
    {
      value: "drafts",
      label: "Drafts",
      summary: "Tasks set aside before they were ready, out of every working view.",
      icon: PenLine,
      shortcut: "r",
    },
  ],
};

export const statsScreen: Screen = {
  path: "/activity",
  label: "Activity",
  icon: ChartColumn,
  summary: "Focus, tasks and captures, day by day.",
  shortcut: "p",
};

export const trashScreen: Screen = {
  path: "/trash",
  label: "Deleted",
  icon: Trash2,
  summary: "Deleted captures and tasks, restorable until retention removes them.",
  shortcut: "x",
  frameless: true,
  views: [
    {
      value: "captures",
      label: "Captures",
      summary: "Deleted captures, newest first.",
    },
    {
      value: "tasks",
      label: "Tasks",
      summary: "Deleted tasks, newest first.",
    },
  ],
};

export const focusScreen: Screen = {
  path: "/focus",
  label: "Focus",
  icon: Timer,
  summary: "The active session, and nothing else on the screen.",
  parent: "/tasks",
  shortcut: "f",
  // The session and its steps are two panes with a divider between them, so the screen draws its
  // own frame the way every other split screen does.
  frameless: true,
};

export const settingsScreen: Screen = {
  path: "/settings",
  label: "Settings",
  icon: Settings,
  summary: "Workspace, day start, retention, theme and token.",
  viewsInSidebar: true,
  shortcut: "s",
  views: [
    {
      value: "general",
      label: "General",
      summary: "This browser's session and its token.",
      icon: SlidersHorizontal,
    },
    {
      value: "appearance",
      label: "Appearance",
      summary: "How Oriel looks on this device.",
      icon: Palette,
    },
    {
      value: "focus",
      label: "Focus",
      summary: "How long the ring runs, and when a session asks whether you are still there.",
      icon: Timer,
    },
    {
      value: "workspace",
      label: "Workspace",
      summary: "The workspace name, its day and how long records are kept.",
      icon: Settings2,
    },
    {
      value: "activity",
      label: "Activity",
      summary: "The log behind your stats, and erasing it.",
      icon: Activity,
    },
  ],
};

export const navScreens: Screen[] = [inboxScreen, tasksScreen, trashScreen, statsScreen];

export const screens: Screen[] = [
  inboxScreen,
  tasksScreen,
  trashScreen,
  focusScreen,
  statsScreen,
  settingsScreen,
];

export interface NavTarget {
  screen: Screen;
  view?: ScreenView;
}

function viewTargets(screen: Screen): NavTarget[] {
  return (screen.views ?? []).filter((view) => view.icon).map((view) => ({ screen, view }));
}

export const navViews: NavTarget[] = [
  ...viewTargets(inboxScreen),
  ...viewTargets(tasksScreen),
  { screen: focusScreen },
];

/** Where Oriel can open. The trash and a session are places to visit, not to start from. */
export const homeTargets: NavTarget[] = [
  { screen: inboxScreen },
  { screen: tasksScreen },
  ...navViews.filter((target) => target.view?.value === "backlog"),
  { screen: statsScreen },
];

export function homePath(preferred: string | null): string {
  return homeTargets.map(targetPath).find((path) => path === preferred) ?? tasksScreen.path;
}

// The count of waiting captures and the day's plan are what the sidebar is for.
const ALWAYS_SHOWN = [inboxScreen.path, tasksScreen.path];

export function canHide(target: NavTarget): boolean {
  return !ALWAYS_SHOWN.includes(targetPath(target));
}

export function isShown(target: NavTarget, hiddenRows: string[]): boolean {
  return !canHide(target) || !hiddenRows.includes(targetPath(target));
}

export function screenView(screen: Screen, value: string | null): ScreenView | undefined {
  return screen.views?.find((view) => view.value === value) ?? screen.views?.[0];
}

export function viewPath(screen: Screen, view: ScreenView): string {
  return view.value === screen.views?.[0]?.value
    ? screen.path
    : `${screen.path}?view=${view.value}`;
}

export function activeScreen(pathname: string): Screen | undefined {
  return screens.find(
    (screen) => pathname === screen.path || pathname.startsWith(`${screen.path}/`),
  );
}

export function parentScreen(screen: Screen | undefined): Screen | undefined {
  return screens.find((candidate) => candidate.path === screen?.parent);
}

export function isScreenActive(pathname: string, row: Screen): boolean {
  const current = activeScreen(pathname);
  return current?.path === row.path || current?.parent === row.path;
}

export function isViewActive(pathname: string, value: string | null, target: NavTarget): boolean {
  if (activeScreen(pathname)?.path !== target.screen.path) {
    return false;
  }
  const active = screenView(target.screen, value)?.value;
  return target.view === undefined ? active === undefined : active === target.view.value;
}

export function targetPath(target: NavTarget): string {
  return target.view === undefined ? target.screen.path : viewPath(target.screen, target.view);
}

export function targetLabel(target: NavTarget): string {
  return target.view?.label ?? target.screen.label;
}

export function targetIcon(target: NavTarget): LucideIcon {
  return target.view?.icon ?? target.screen.icon;
}

export function targetShortcut(target: NavTarget): string | undefined {
  return target.view?.shortcut ?? target.screen.shortcut;
}

export const sequenceTargets: { key: string; to: string }[] = [
  ...navScreens.map((screen) => ({ key: screen.shortcut, to: screen.path })),
  ...navViews.map((target) => ({ key: targetShortcut(target), to: targetPath(target) })),
  { key: settingsScreen.shortcut, to: settingsScreen.path },
].flatMap(({ key, to }) => (key === undefined ? [] : [{ key, to }]));

// The sequence map is keyed by letter, so a repeat would silently cost one row its keyboard route.
export function duplicateSequenceKeys(): string[] {
  const seen = new Set<string>();
  const repeated: string[] = [];
  for (const { key } of sequenceTargets) {
    if (seen.has(key)) {
      repeated.push(key);
    }
    seen.add(key);
  }
  return repeated;
}
