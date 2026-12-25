import { useDayProgress } from "./use-day-progress";

const NOTHING_PLANNED = "Nothing planned for today.";

// A day nobody planned is not a day nobody achieved anything in, so it reports no fraction at all
// rather than a nought out of nought that reads as a verdict.
export function DayProgress() {
  const { data } = useDayProgress();

  if (data === undefined) {
    return null;
  }

  if (data.tasks_planned === 0) {
    // Only one of the two is ever displayed, so only one is ever announced. The short form is the
    // same neutral statement: a phone header cannot hold the sentence beside a title and a button.
    return (
      <p className="min-w-0 truncate text-xs text-muted-foreground" title={NOTHING_PLANNED}>
        <span className="hidden sm:inline">{NOTHING_PLANNED}</span>
        <span className="sm:hidden">Nothing planned</span>
      </p>
    );
  }

  return (
    <p className="min-w-0 truncate text-xs text-muted-foreground tabular-nums">
      {data.tasks_done} of {data.tasks_planned} done
    </p>
  );
}
