import { useEffect, useRef } from "react";

const typingTags = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const ARM_TIMEOUT_MS = 1500;

export function useSequence(
  prefix: string,
  handlers: Record<string, () => void>,
  enabled = true,
): void {
  const latest = useRef(handlers);

  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let armed = false;
    let timer: number | null = null;

    const disarm = () => {
      armed = false;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || typingTags.has(target?.tagName ?? "")) {
        return;
      }

      const key = event.key.toLowerCase();
      if (!armed) {
        if (key === prefix) {
          armed = true;
          timer = window.setTimeout(disarm, ARM_TIMEOUT_MS);
          event.preventDefault();
        }
        return;
      }

      const handler = latest.current[key];
      disarm();
      if (handler) {
        event.preventDefault();
        handler();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      disarm();
    };
  }, [prefix, enabled]);
}
