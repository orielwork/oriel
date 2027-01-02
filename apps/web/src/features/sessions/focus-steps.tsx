import { Circle, ListChecks } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { type Step, useStepCompletion, useSteps } from "@/features/tasks/use-steps";
import { cn } from "@/lib/utils";
import { POLL_MS } from "./use-active-session";

export function useFocusSteps(taskId: string) {
  const query = useSteps(taskId, POLL_MS);
  const steps = query.data;
  const incomplete = steps?.filter((step) => step.completed_at === null) ?? [];
  const [current, ...later] = incomplete;

  return {
    query,
    reading:
      steps === undefined
        ? undefined
        : {
            current: current as Step | undefined,
            later,
            done: steps.length - incomplete.length,
          },
  };
}

/**
 * The step the session is on, for the pane that has no step list beside it. It is one line at the
 * size every other step is read at, with the tick it needs to be finished from here: the rest of
 * the list is a pane away and nothing else about it belongs on the timer.
 */
export function CurrentStep({ taskId, className }: { taskId: string; className?: string }) {
  const { query, reading } = useFocusSteps(taskId);
  const completion = useStepCompletion(taskId);

  // A failed poll keeps whatever was last read, because the work is still happening and the news
  // that one refresh did not land is worth less than the step it would replace.
  if (reading === undefined) {
    return query.isError ? null : (
      <div aria-busy className={cn("flex", className)}>
        <span className="sr-only">Loading the steps</span>
        <span aria-hidden className="h-4 w-40 animate-pulse rounded-sm bg-muted" />
      </div>
    );
  }

  const { current } = reading;

  // Completing the last step leaves the task open, so this is a resting state and not an error:
  // the session goes on until it is ended.
  if (current === undefined) {
    return <p className={cn("text-[0.8125rem] text-muted-foreground", className)}>No step left.</p>;
  }

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="size-6 shrink-0"
        aria-label={`Complete ${current.content}`}
        disabled={completion.isPending}
        onClick={() => completion.mutate({ id: current.id, done: true })}
      >
        <Circle className="size-4 text-muted-foreground/50" />
      </Button>
      <p className="min-w-0 flex-1 text-[0.8125rem] font-medium break-words">{current.content}</p>
    </div>
  );
}

/**
 * The way to the steps where they have no pane of their own. It is a link rather than a button,
 * so the steps are somewhere you went and the browser's own back takes you off them.
 */
export function StepsLink({ taskId, to }: { taskId: string; to: string }) {
  const { reading } = useFocusSteps(taskId);
  const behind = reading === undefined ? 0 : reading.later.length;

  return (
    <Button variant="ghost" size="sm" className="shrink-0" asChild>
      <Link to={to}>
        <ListChecks className="text-muted-foreground" />
        Steps
        {behind === 0 ? null : <span className="text-muted-foreground tabular-nums">{behind}</span>}
      </Link>
    </Button>
  );
}
