import { useSyncExternalStore } from "react";
import { readStored, writeStored } from "@/lib/storage";

export const PREFERENCES_STORAGE_KEY = "oriel.preferences";

export const FONT_SIZES = ["small", "default", "large", "larger"] as const;
export type FontSize = (typeof FONT_SIZES)[number];

/** What this browser prefers. Theme and motion were here first and keep their own keys. */
export interface Preferences {
  /** The path Oriel opens on, or null for the one it picks. */
  home: string | null;
  /** The paths of the sidebar rows that are hidden. */
  hiddenRows: string[];
  fontSize: FontSize;
  pointerCursor: boolean;
  underlineLinks: boolean;
}

const DEFAULTS: Preferences = {
  home: null,
  hiddenRows: [],
  fontSize: "default",
  pointerCursor: false,
  underlineLinks: true,
};

function parse(raw: string | null): Preferences {
  if (raw === null) {
    return DEFAULTS;
  }
  try {
    const stored = JSON.parse(raw) as Partial<Record<keyof Preferences, unknown>> | null;
    return {
      home: typeof stored?.home === "string" ? stored.home : DEFAULTS.home,
      hiddenRows: Array.isArray(stored?.hiddenRows)
        ? stored.hiddenRows.filter((path) => typeof path === "string")
        : DEFAULTS.hiddenRows,
      fontSize: FONT_SIZES.find((size) => size === stored?.fontSize) ?? DEFAULTS.fontSize,
      pointerCursor: stored?.pointerCursor === true,
      underlineLinks: stored?.underlineLinks !== false,
    };
  } catch {
    return DEFAULTS;
  }
}

const listeners = new Set<() => void>();
// Holds what a full or blocked store refused, so a choice still lasts until the page is closed.
let unsaved: string | null = null;
let cached: { raw: string | null; value: Preferences } = { raw: null, value: DEFAULTS };

export function readPreferences(): Preferences {
  const raw = unsaved ?? readStored(PREFERENCES_STORAGE_KEY);
  if (raw !== cached.raw) {
    cached = { raw, value: parse(raw) };
  }
  return cached.value;
}

function applyPreferences(): void {
  const { fontSize, pointerCursor, underlineLinks } = readPreferences();
  const { dataset } = document.documentElement;
  dataset.fontSize = fontSize;
  dataset.pointerCursor = String(pointerCursor);
  dataset.underlineLinks = String(underlineLinks);
}

function changed(): void {
  applyPreferences();
  for (const listener of listeners) {
    listener();
  }
}

export function setPreferences(changes: Partial<Preferences>): void {
  const next = JSON.stringify({ ...readPreferences(), ...changes });
  writeStored(PREFERENCES_STORAGE_KEY, next);
  unsaved = readStored(PREFERENCES_STORAGE_KEY) === next ? null : next;
  changed();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("storage", changed);
    // Another tab may have changed them while nothing here was listening, as on the sign-in page.
    applyPreferences();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("storage", changed);
    }
  };
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, readPreferences);
}
