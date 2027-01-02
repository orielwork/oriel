import { CirclePause, CirclePlay, PenLine, Square, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ViewTransition } from "@/components/layout/view-transition";
import { Button } from "@/components/ui/button";
import { CaptureDialog } from "@/features/captures/capture-dialog";
import { useTask } from "@/features/tasks/use-task";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { chime } from "@/lib/chime";
import { CheckInActions, CheckInPrompt, checkInNote } from "./check-in-panel";
import { duration, type Phase, phases, plannedMs, ringReading, sessionPhase } from "./display";
import { EndDialog } from "./end-dialog";
import { FocusRing } from "./focus-ring";
import { CurrentStep, StepsLink } from "./focus-steps";
import type { Session } from "./use-active-session";
import { useSessionEvent } from "./use-session-actions";

// The two moments worth a sound: the ring reaching zero, and the break it suggested being over.
const CHIMES: ReadonlySet<Phase> = new Set<Phase>(["overtime", "rested"]);

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) {
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  return now;
}

// A chime announces a change, so arriving at a session that is already in overtime makes no
// sound: there is nothing to announce to someone who has just looked at it. Coming back from an
// interruption to a ring that had already run out is the same.
export function useChimeOnChange(phase: Phase) {
  const previous = useRef<Phase | null>(null);

  useEffect(() => {
    const from = previous.current;
    if (from !== null && from !== "interrupted" && from !== phase && CHIMES.has(phase)) {
      chime();
    }
    previous.current = phase;
  }, [phase]);
}

function TaskTitle({ taskId }: { taskId: string }) {
  const query = useTask(taskId);
  const task = query.data;

  if (task === undefined) {
    return query.isError ? (
      <div className="flex flex-col items-center gap-2">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    ) : (
      <div aria-busy className="flex justify-center">
        <span className="sr-only">Loading the task</span>
        <span aria-hidden className="h-6 w-48 animate-pulse rounded-sm bg-muted" />
      </div>
    );
  }

  // The description is not here. A session is the next action and the time it is given; the
  // reference material behind the task is read on the task.
  return <h1 className="text-center text-lg font-medium break-words">{task.title}</h1>;
}

/**
 * The timer half of the screen. It holds the ring, what the session is on, and the controls, and
 * nothing that is said somewhere else: the state's own words are in the sidebar's session bar and
 * in the ring's caption, and the session's running length is in that bar too.
 *
 * `stepsHref` is set only where the steps have no pane of their own, which is the narrow layout.
 */
export function FocusSession({
  session,
  stepsHref,
}: {
  session: Session;
  stepsHref: string | null;
}) {
  const [noting, setNoting] = useState(false);
  const [ending, setEnding] = useState(false);
  const workspace = useWorkspace();
  const event = useSessionEvent(session.id, session.task_id);
  const now = useNow(session.state !== "ended");
  const phase = sessionPhase(session, now);
  const look = phases[phase];
  const ring = ringReading(session, phase, now);
  const paused = session.state === "break" || session.state === "interrupted";
  // While one is running the ring is already counting it.
  const interruptions = phase === "interrupted" ? 0 : session.durations.interrupted_ms;

  useChimeOnChange(phase);

  // The question is a decision about what gets recorded, so it waits for the grace period to be
  // known rather than guessing it. Until then the ordinary controls are still the way out.
  const asking = phase === "checkin" ? workspace.data : undefined;
  // The line under the task is the phase's note, except while the question is up, when what the
  // answer will record belongs there instead: it is the same line saying the same kind of thing.
  const note =
    asking === undefined ? look.note : checkInNote(session, now, asking.check_in_grace_minutes);

  return (
    // `m-auto` rather than `justify-center`, so the session sits in the middle of the pane it has
    // and still scrolls from the top when it outgrows it.
    <div className="m-auto flex w-full max-w-md flex-col items-center gap-5 px-4 py-8">
      <FocusRing
        fraction={ring.fraction}
        tone={look.tone}
        interrupted={interruptions / plannedMs(session)}
      >
        {/* The question takes the middle the time was being counted in, and the two cross-fade:
            the ring itself stays, because the phase's colour and its full stand are the other
            half of what the question is saying. */}
        <ViewTransition
          id={asking === undefined ? "timer" : "checkin"}
          className="items-center gap-0.5"
        >
          {asking === undefined ? (
            <>
              <p
                role="timer"
                aria-label="Focus"
                className="text-4xl font-medium text-foreground tabular-nums"
              >
                {ring.over ? "+" : ""}
                {duration(ring.ms)}
              </p>
              <p className="text-[0.8125rem]">{ring.caption}</p>
              {interruptions === 0 ? null : (
                <p className="flex items-center gap-1.5 text-xs text-status-interrupted tabular-nums">
                  <span aria-hidden className="size-1.5 rounded-full bg-status-interrupted" />
                  {duration(interruptions)} interrupted
                </p>
              )}
            </>
          ) : (
            <CheckInPrompt session={session} now={now} />
          )}
        </ViewTransition>
      </FocusRing>

      <div className="flex flex-col items-center gap-1">
        <TaskTitle taskId={session.task_id} />
        {note === "" ? null : (
          <p className="text-center text-[0.8125rem] text-muted-foreground text-balance">{note}</p>
        )}
      </div>

      {stepsHref === null ? null : (
        <div className="flex w-full items-center gap-2 border-t pt-4">
          <CurrentStep taskId={session.task_id} className="min-w-0 flex-1" />
          <StepsLink taskId={session.task_id} to={stepsHref} />
        </div>
      )}

      {/* Leaving is not one of the things you do during a session, so it sits at the far end of
          the row from the things that are. While the question is being asked its answers are what
          this row holds: they are what there is to do, and End is still the way out of it. */}
      <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-4">
        <ViewTransition
          id={asking === undefined ? (paused ? "paused" : "running") : "checkin"}
          className="flex-row flex-wrap items-center gap-2"
        >
          {asking !== undefined ? (
            <CheckInActions
              session={session}
              now={now}
              graceMinutes={asking.check_in_grace_minutes}
              pending={event.isPending}
              onCheckIn={(at) =>
                event.mutate(at === undefined ? { type: "checkin" } : { type: "checkin", at })
              }
            />
          ) : paused ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => event.mutate({ type: "resume" })}
                disabled={event.isPending}
              >
                <CirclePlay />
                Resume
              </Button>
              {phase === "interrupted" ? (
                <Button variant="outline" size="sm" onClick={() => setNoting(true)}>
                  <PenLine />
                  Write it down
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button
                variant={phase === "overtime" ? "default" : "outline"}
                size="sm"
                onClick={() => event.mutate({ type: "break" })}
                disabled={event.isPending}
              >
                <CirclePause />
                Break
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => event.mutate({ type: "interrupt" })}
                disabled={event.isPending}
              >
                <TriangleAlert />
                Interrupt
              </Button>
            </>
          )}
        </ViewTransition>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setEnding(true)}
          disabled={event.isPending}
        >
          <Square />
          End
        </Button>
      </div>

      <CaptureDialog
        open={noting}
        onOpenChange={setNoting}
        source="interruption"
        hint="It goes to the inbox, to deal with later. The session waits until you resume it."
      />
      <EndDialog
        open={ending}
        pending={event.isPending}
        onOpenChange={setEnding}
        onEnd={(completeTask) => {
          setEnding(false);
          event.mutate(completeTask ? { type: "end", complete_task: true } : { type: "end" });
        }}
      />
    </div>
  );
}
