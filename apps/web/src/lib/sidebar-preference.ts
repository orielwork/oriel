import { readStored, removeStored, writeStored } from "@/lib/storage";

export const SIDEBAR_STORAGE_KEY = "oriel.sidebar";
export const MIN_SIDEBAR_WIDTH = 208;
export const MAX_SIDEBAR_WIDTH = 384;
export const DEFAULT_SIDEBAR_WIDTH = 248;
export const DRAWER_MAX_WIDTH = 330;
export const DESKTOP_QUERY = "(min-width: 768px)";

export interface SidebarPreference {
  collapsed: boolean;
  width: number;
  viewsOpen: boolean;
}

export function clampSidebarWidth(width: number): number {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(width)));
}

export function readSidebarPreference(): SidebarPreference {
  const fallback: SidebarPreference = {
    collapsed: !window.matchMedia(DESKTOP_QUERY).matches,
    width: DEFAULT_SIDEBAR_WIDTH,
    viewsOpen: true,
  };

  const raw = readStored(SIDEBAR_STORAGE_KEY);
  if (!raw) {
    return fallback;
  }

  try {
    const stored = JSON.parse(raw) as Partial<SidebarPreference>;
    return {
      collapsed: typeof stored.collapsed === "boolean" ? stored.collapsed : fallback.collapsed,
      width: typeof stored.width === "number" ? clampSidebarWidth(stored.width) : fallback.width,
      viewsOpen: typeof stored.viewsOpen === "boolean" ? stored.viewsOpen : fallback.viewsOpen,
    };
  } catch {
    removeStored(SIDEBAR_STORAGE_KEY);
    return fallback;
  }
}

export function writeSidebarPreference(preference: SidebarPreference): void {
  writeStored(SIDEBAR_STORAGE_KEY, JSON.stringify(preference));
}
