import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { usePlanTask } from "./use-plan";
import { type Task, useTasks } from "./use-tasks";

// The cue only works if it names an occasion that comes before the opportunity, so the form is
// laid out as the sentence it produces rather than as a field called "trigger".
function CueForm({ task }: { task: Task }) {
  const [cue, setCue] = useState(task.trigger ?? "");
  const plan = usePlanTask();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = cue.trim();
    if (next === (task.trigger ?? "")) {
      return;
    }
    plan.mutate({ id: task.id, changes: { trigger: next === "" ? null : next } });
  }

  return (
    <form className="flex flex-wrap items-center gap-1 text-xs" onSubmit={submit}>
      <span className="text-muted-foreground">When</span>
      <Input
        aria-label={`Cue for ${task.title}`}
        value={cue}
        placeholder="after lunch"
        className="h-7 w-40 text-[13px]"
        onChange={(event) => setCue(event.target.value)}
        onBlur={() => {
          const next = cue.trim();
          if (next !== (task.trigger ?? "")) {
            plan.mutate({ id: task.id, changes: { trigger: next === "" ? null : next } });
          }
        }}
      />
      <span className="text-muted-foreground">, I'll {task.title}</span>
    </form>
  );
}

function DayRow({
  task,
  index,
  tasks,
  day,
}: {
  task: Task;
  index: number;
  tasks: Task[];
  day: string;
}) {
  const plan = usePlanTask();
  const above = tasks[index - 1];
  const below = tasks[index + 1];

  return (
    <li className="flex flex-col gap-1 rounded-lg border px-2 py-1.5">
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 flex-1 text-[13px] break-words">{task.title}</span>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Move ${task.title} up`}
            disabled={above === undefined}
            onClick={() => {
              if (above !== undefined) {
                plan.mutate({ id: task.id, changes: { position: { before: above.id } } });
              }
            }}
          >
            <ArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Move ${task.title} down`}
            disabled={below === undefined}
            onClick={() => {
              if (below !== undefined) {
                plan.mutate({ id: task.id, changes: { position: { after: below.id } } });
              }
            }}
          >
            <ArrowDown />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Take ${task.title} off ${day}`}
            onClick={() =>
              plan.mutate({
                id: task.id,
                changes: { planned_for: null },
                told: "Back in the pool.",
              })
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

export function PlanMode({
  day,
  onDayChange,
  onClose,
}: {
  day: string;
  onDayChange: (day: string) => void;
  onClose: () => void;
}) {
  const planned = useTasks("today");
  const pool = useTasks("backlog");
  const plan = usePlanTask();

  const dayTasks = planned.data?.pages.flatMap((page) => page.tasks) ?? [];
  const candidates = pool.data?.pages.flatMap((page) => page.tasks) ?? [];

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-4xl">
        <div className="flex flex-col gap-2">
          <DialogTitle>Plan a day</DialogTitle>
          <DialogDescription>
            The day and everything that could go in it, together, so the size of the day is visible
            before it is committed to.
          </DialogDescription>
          {/* The day is shown and editable rather than assumed, because the client cannot work
              out the workspace's own day and must not write one the user never saw. */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <label htmlFor="plan-day">Planning for</label>
            <Input
              id="plan-day"
              type="date"
              value={day}
              className="h-7 w-40 text-[13px]"
              onChange={(event) => onDayChange(event.target.value)}
            />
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
                  <DayRow key={task.id} task={task} index={index} tasks={dayTasks} day={day} />
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-xs text-muted-foreground">Candidates, newest first</h3>
            {candidates.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">Nothing waiting.</p>
            ) : (
              <ul aria-label="Candidates" className="flex max-h-96 flex-col gap-1 overflow-y-auto">
                {candidates.map((task) => (
                  <li key={task.id} className="flex items-start justify-between gap-2 px-2 py-1">
                    <span className="line-clamp-2 flex-1 text-[13px] break-words">
                      {task.title}
                      {/* Shown because it is information, and never sorted on. */}
                      {task.deadline === null ? null : (
                        <span className="ml-1.5 text-xs text-muted-foreground">
                          Due {task.deadline}
                        </span>
                      )}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Plan ${task.title} for ${day}`}
                      onClick={() =>
                        plan.mutate({
                          id: task.id,
                          changes: { planned_for: day, position: "end" },
                        })
                      }
                    >
                      <Plus />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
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
