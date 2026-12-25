import { useEffect, useState } from "react";
import { Link } from "react-router";
import { elapsedSince, type SessionState, sessionStates } from "@/features/sessions/display";
import { cn } from "@/lib/utils";
import { focusScreen } from "@/routes/screens";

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
      <span
        aria-hidden
        className={cn("size-1.5 shrink-0 rounded-full", sessionStates[state].dot)}
      />
      <span className="font-medium tabular-nums">{elapsedSince(startedAt, now)}</span>
      <span className="min-w-0 truncate text-muted-foreground">{sessionStates[state].label}</span>
    </Link>
  );
}
