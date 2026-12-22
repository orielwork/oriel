import { useEffect, useState } from "react";
import { Link } from "react-router";
import { cn } from "@/lib/utils";
import { focusScreen } from "@/routes/screens";

type SessionState = "focus" | "interrupted" | "break" | "ended";

const states: Record<SessionState, { label: string; dot: string }> = {
  focus: { label: "In a session", dot: "bg-status-focus animate-pulse" },
  interrupted: { label: "Interrupted", dot: "bg-status-interrupted" },
  break: { label: "On a break", dot: "bg-status-break" },
  ended: { label: "Session ended", dot: "bg-status-ended" },
};

function elapsedSince(startedAt: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) {
    parts.unshift(Math.floor(seconds / 3600));
  }
  return parts.map((part, index) => (index === 0 ? part : String(part).padStart(2, "0"))).join(":");
}

interface SessionBarProps {
  startedAt: number;
  state: SessionState;
  onNavigate?: (() => void) | undefined;
}

export function SessionBar({ startedAt, state, onNavigate }: SessionBarProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <Link
      to={focusScreen.path}
      onClick={onNavigate}
      className="flex h-9 items-center gap-2 rounded-lg border bg-background/60 px-2 text-[13px] outline-none transition-colors hover:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-foreground/5 dark:hover:bg-foreground/10"
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", states[state].dot)} />
      <span className="font-medium tabular-nums">{elapsedSince(startedAt, now)}</span>
      <span className="min-w-0 truncate text-muted-foreground">{states[state].label}</span>
    </Link>
  );
}
