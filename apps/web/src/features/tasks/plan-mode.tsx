import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { isCalendarDate, usePlanTask } from "./use-plan";
import { pagedTasks, type Task, useTasks } from "./use-tasks";

// The cue only works if it names an occasion that comes before the opportunity, so the form is
// laid out as the sentence it produces rather than as a field called "trigger".
function CueForm({ task }: { task: Task }) {
  const [cue, setCue] = useState(task.trigger ?? "");
  const plan = usePlanTask(task.id);

  function save() {
    const next = cue.trim();
    if (plan.isPending || next === (task.trigger ?? "")) {
      return;
    }
    plan.mutate({ changes: { trigger: next === "" ? null : next } });
  }

  return (
    <form
      className="flex flex-wrap items-center gap-1 text-xs"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <span className="text-muted-foreground">When</span>
      <Input
        aria-label={`Cue for ${task.title}`}
        value={cue}
        placeholder="after lunch"
        disabled={plan.isPending}
        className="h-7 w-40 text-[13px]"
        onChange={(event) => setCue(event.target.value)}
        onBlur={save}
      />
      <span className="text-muted-foreground">, I'll {task.title}</span>
    </form>
  );
}

function DayRow({
  task,
  above,
  below,
  day,
}: {
  task: Task;
  above: Task | undefined;
  below: Task | undefined;
  day: string;
}) {
  const plan = usePlanTask(task.id);

  return (
    <li className="flex flex-col gap-1 rounded-lg border px-2 py-1.5">
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 flex-1 text-[13px] break-words">{task.title}</span>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Move ${task.title} up`}
            disabled={above === undefined || plan.isPending}
            onClick={() => {
              if (above !== undefined) {
                plan.mutate({ changes: { position: { before: above.id } } });
              }
            }}
          >
            <ArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Move ${task.title} down`}
            disabled={below === undefined || plan.isPending}
            onClick={() => {
              if (below !== undefined) {
                plan.mutate({ changes: { position: { after: below.id } } });
              }
            }}
          >
            <ArrowDown />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Take ${task.title} off ${day}`}
            disabled={plan.isPending}
            onClick={() =>
              plan.mutate({ changes: { planned_for: null }, told: "Back in the pool." })
            }
          >
            <X />
          </Button>
        </div>
      </div>
      <CueForm task={task} />
    </li>
  );
}

function CandidateRow({ task, day }: { task: Task; day: string }) {
  const plan = usePlanTask(task.id);

  return (
    <li className="flex items-start justify-between gap-2 px-2 py-1">
      <span className="line-clamp-2 flex-1 text-[13px] break-words">
        {task.title}
        {/* Shown because it is information, and never sorted on. */}
        {task.deadline === null ? null : (
          <span className="ml-1.5 text-xs text-muted-foreground">Due {task.deadline}</span>
        )}
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Plan ${task.title} for ${day}`}
        disabled={plan.isPending}
        onClick={() => plan.mutate({ changes: { planned_for: day, position: "end" } })}
      >
        <Plus />
      </Button>
    </li>
  );
}

function MoreButton({
  label,
  onClick,
  busy,
}: {
  label: string;
  onClick: () => void;
  busy: boolean;
}) {
  return (
    <div className="flex justify-center py-1">
      <Button variant="outline" size="xs" aria-busy={busy} disabled={busy} onClick={onClick}>
        {label}
      </Button>
    </div>
  );
}

export function PlanMode({
  day,
  onDayChange,
  onClose,
}: {
  day: string;
  onDayChange: (day: string) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState(day);
  // Both columns read the day being planned, not the day it happens to be.
  const planned = useTasks("planned", day);
  const pool = useTasks("backlog", day);

  const dayTasks = pagedTasks(planned.data);
  const candidates = pagedTasks(pool.data);

  function changeDay(value: string) {
    setTyped(value);
    if (isCalendarDate(value)) {
      onDayChange(value);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[calc(100vh-4rem)] max-w-4xl flex-col overflow-y-auto">
        <div className="flex flex-col gap-2">
          <DialogTitle>Plan a day</DialogTitle>
          <DialogDescription>
            The day and everything that could go in it, together, so the size of the day is visible
            before it is committed to.
          </DialogDescription>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <label htmlFor="plan-day">Planning for</label>
            <Input
              id="plan-day"
              type="date"
              value={typed}
              aria-invalid={!isCalendarDate(typed)}
              className="h-7 w-40 text-[13px]"
              onChange={(event) => changeDay(event.target.value)}
            />
            {isCalendarDate(typed) ? null : <span>Pick a day to plan.</span>}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="flex flex-col gap-2">
            <h3 className="text-xs text-muted-foreground">
              The day, in the order you mean to work
            </h3>
            {dayTasks.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">Nothing planned yet.</p>
            ) : (
              <ul aria-label="Planned" className="flex flex-col gap-1">
                {dayTasks.map((task, index) => (
                  <DayRow
                    key={task.id}
                    task={task}
                    above={dayTasks[index - 1]}
                    below={dayTasks[index + 1]}
                    day={day}
                  />
                ))}
              </ul>
            )}
            {planned.hasNextPage ? (
              <MoreButton
                label="More planned"
                busy={planned.isFetchingNextPage}
                onClick={() => void planned.fetchNextPage()}
              />
            ) : null}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-xs text-muted-foreground">Candidates, newest first</h3>
            {candidates.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">Nothing waiting.</p>
            ) : (
              <ul aria-label="Candidates" className="flex flex-col gap-1">
                {candidates.map((task) => (
                  <CandidateRow key={task.id} task={task} day={day} />
                ))}
              </ul>
            )}
            {/* Without this the surface whose point is seeing everything at once shows fifty. */}
            {pool.hasNextPage ? (
              <MoreButton
                label="More candidates"
                busy={pool.isFetchingNextPage}
                onClick={() => void pool.fetchNextPage()}
              />
            ) : null}
          </section>
        </div>

        <div className="flex items-center justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
