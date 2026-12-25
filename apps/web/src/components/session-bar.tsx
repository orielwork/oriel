import { useEffect, useState } from "react";
import { Link } from "react-router";
import { elapsedSince, type SessionState, sessionStates } from "@/features/sessions/display";
import { useTask } from "@/features/tasks/use-task";
import { cn } from "@/lib/utils";
import { focusScreen } from "@/routes/screens";

interface SessionBarProps {
  taskId: string;
  startedAt: number;
  state: SessionState;
  onNavigate?: (() => void) | undefined;
}

export function SessionBar({ taskId, startedAt, state, onNavigate }: SessionBarProps) {
  const [now, setNow] = useState(() => Date.now());
  // The session carries the task's id and not its title, so the bar reads the task rather than the
  // session payload growing a copy of a name that can be edited behind it.
  const title = useTask(taskId).data?.title;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <Link
      to={focusScreen.path}
      onClick={onNavigate}
      className="flex min-h-9 flex-col justify-center gap-0.5 rounded-lg border bg-background/60 px-2 py-1 text-[13px] outline-none transition-colors hover:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-foreground/5 dark:hover:bg-foreground/10"
    >
      <span className="flex items-center gap-2">
        <span
          aria-hidden
          className={cn("size-1.5 shrink-0 rounded-full", sessionStates[state].dot)}
        />
        <span className="font-medium tabular-nums">{elapsedSince(startedAt, now)}</span>
        {/* The state keeps its words beside the dot whatever else the bar says, because a paused
            session that only looked paused would be the one thing here worth getting wrong. */}
        <span className="min-w-0 truncate text-muted-foreground">{sessionStates[state].label}</span>
      </span>
      {title === undefined ? null : (
        <span className="min-w-0 truncate pl-3.5 text-xs text-muted-foreground">{title}</span>
      )}
    </Link>
  );
}
