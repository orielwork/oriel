export interface Shortcut {
  key: string;
}

export const CAPTURE_SHORTCUT: Shortcut = { key: "c" };
export const NEW_TASK_SHORTCUT: Shortcut = { key: "t" };

export function shortcutLabel({ key }: Shortcut): string {
  return key.toUpperCase();
}

export const SEQUENCE_PREFIX = "g";

export function sequenceLabel(key: string): string {
  return `${SEQUENCE_PREFIX.toUpperCase()} then ${key.toUpperCase()}`;
}
