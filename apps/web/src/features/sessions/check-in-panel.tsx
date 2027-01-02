import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { minutes } from "./display";
import type { Session } from "./use-active-session";

function clockTime(at: number): string {
  return new Date(at).toLocaleTimeString(undefined, { timeStyle: "short" });
}

function spell(count: number): string {
  return `${count} ${count === 1 ? "minute" : "minutes"}`;
}

/**
 * The session asks this because it cannot know whether a laptop was asleep or a person was
 * working. The answer is the only thing that adds time, and the late path adds nothing unless it
 * is asked to: a sleepy tap must not be able to record eight hours of focus.
 *
 * It is asked in the screen's own furniture rather than in a card under it. The question takes the
 * ring's middle, where the time it is asking about was being counted; the sentence behind it takes
 * the line the phase's note stands on; and the answers take the row the session's other controls
 * are already in. A card below all three pushed the ring off centre and out of the pane.
 */
export function CheckInPrompt({ session, now }: { session: Session; now: number }) {
  const dueAt = session.check_in_due_at ?? now;

  return (
    <>
      <p className="text-center text-xl leading-tight font-medium text-balance text-foreground">
        Still focusing?
      </p>
      <p className="text-center text-[0.8125rem] text-balance">Stopped at {clockTime(dueAt)}</p>
    </>
  );
}

export function checkInNote(session: Session, now: number, graceMinutes: number): string {
  const dueAt = session.check_in_due_at ?? now;
  const since = session.focus_since ?? dueAt;

  return now - dueAt <= graceMinutes * 60_000
    ? `Say so and the ${spell(minutes(now - dueAt))} since then count as work.`
    : `${spell(minutes(dueAt - since))} of focus are on the clock. Resuming adds nothing to that.`;
}

export function CheckInActions({
  session,
  now,
  graceMinutes,
  pending,
  onCheckIn,
}: {
  session: Session;
  now: number;
  graceMinutes: number;
  pending: boolean;
  onCheckIn: (at?: number) => void;
}) {
  const [adjustment, setAdjustment] = useState(0);
  const [adjusting, setAdjusting] = useState(false);

  const dueAt = session.check_in_due_at ?? now;
  const since = session.focus_since ?? dueAt;
  const counted = minutes(dueAt - since);
  const spare = minutes(now - dueAt);

  if (now - dueAt <= graceMinutes * 60_000) {
    return (
      <Button size="sm" disabled={pending} onClick={() => onCheckIn()}>
        Still going
      </Button>
    );
  }

  return (
    <>
      <Button size="sm" disabled={pending} onClick={() => onCheckIn(dueAt + adjustment * 60_000)}>
        Resume
      </Button>
      {/* The correction is a control of its own rather than a row that opens under the buttons:
          the screen is one centred column, and anything that grows it pushes the ring off centre.
          It carries its own answer, so the slider is set and sent in one place. */}
      <Popover open={adjusting} onOpenChange={setAdjusting}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" disabled={pending}>
            Adjust time
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-3">
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-4">
              <label htmlFor="checkin-adjust" className="text-sm">
                Add time I worked
              </label>
              <output htmlFor="checkin-adjust" className="text-sm tabular-nums">
                {spell(counted + adjustment)}
              </output>
            </div>
            {/* It starts at nothing in both directions, so the session records what was asked for
                rather than what the control happened to be resting on. */}
            <Slider
              id="checkin-adjust"
              aria-label="Add time I worked"
              min={-counted}
              max={Math.max(1, spare)}
              step={5}
              value={[adjustment]}
              onValueChange={([next]) => setAdjustment(next ?? 0)}
            />
            <Button
              size="sm"
              disabled={pending}
              onClick={() => {
                setAdjusting(false);
                onCheckIn(dueAt + adjustment * 60_000);
              }}
            >
              Resume with that
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
