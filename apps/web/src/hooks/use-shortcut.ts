import { useEffect, useRef } from "react";
import type { Shortcut } from "@/lib/shortcuts";

const typingTags = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function useShortcut({ key, mod = false }: Shortcut, handler: () => void): void {
  const latest = useRef(handler);

  useEffect(() => {
    latest.current = handler;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== key || event.altKey) {
        return;
      }
      if (mod !== (event.metaKey || event.ctrlKey)) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || typingTags.has(target?.tagName ?? "")) {
        return;
      }
      if (document.querySelector('[role="dialog"], [role="menu"]') !== null) {
        return;
      }
      event.preventDefault();
      latest.current();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [key, mod]);
}
