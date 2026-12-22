export interface Shortcut {
  key: string;
  mod?: boolean;
}

export const CAPTURE_SHORTCUT: Shortcut = { key: "c" };
export const SEARCH_SHORTCUT: Shortcut = { key: "k", mod: true };

function isApple(): boolean {
  return /mac|iphone|ipad/i.test(navigator.userAgent);
}

export function shortcutLabel({ key, mod = false }: Shortcut): string {
  const name = key.toUpperCase();
  if (!mod) {
    return name;
  }
  return isApple() ? `⌘${name}` : `Ctrl ${name}`;
}

export const SEQUENCE_PREFIX = "g";

export function sequenceLabel(key: string): string {
  return `${SEQUENCE_PREFIX.toUpperCase()} then ${key.toUpperCase()}`;
}
