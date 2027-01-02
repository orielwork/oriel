import { useEffect, useState } from "react";
import { Link } from "react-router";
import { elapsedSince, sessionStates } from "@/features/sessions/display";
import { useActiveSession } from "@/features/sessions/use-active-session";
import { cn } from "@/lib/utils";
import { focusScreen } from "@/routes/screens";

export function SessionIndicator() {
  const session = useActiveSession().data;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!session) {
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  // The slot keeps its height with nothing running, or the status bar changes shape every time a
  // session starts and ends.
  if (!session) {
    return (
      <div className="flex px-3 py-1 sm:px-1">
        <span className="flex w-full items-center gap-2 text-[0.8125rem] text-muted-foreground sm:w-auto">
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-muted-foreground/30" />
          No session
        </span>
      </div>
    );
  }
  const state = session.state;

  return (
    <div className="flex px-3 py-1 sm:px-1">
      <Link
        to={focusScreen.path}
        className="flex w-full items-center gap-2 rounded-md text-[0.8125rem] outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-auto"
      >
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden
            className={cn("size-2 shrink-0 rounded-full", sessionStates[state].dot)}
          />
          <span className="font-medium tabular-nums text-foreground">
            {elapsedSince(session.started_at, now)}
          </span>
        </span>
        <span className="ml-auto text-muted-foreground sm:ml-0">{sessionStates[state].label}</span>
      </Link>
    </div>
  );
}
