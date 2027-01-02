import { Circle, CircleCheck, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SortableList, useSortableRow } from "@/components/ui/sortable";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { OrderMenu } from "./order-menu";
import {
  type Step,
  useAddStep,
  useDeleteStep,
  useEditStep,
  useMoveStep,
  useStepCompletion,
  useSteps,
} from "./use-steps";

function StepAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          className="size-6"
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function StepRow({
  step,
  above,
  below,
  isNext,
  taskId,
  editable,
}: {
  step: Step;
  above: Step | undefined;
  below: Step | undefined;
  isNext: boolean;
  taskId: string;
  editable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [content, setContent] = useState(step.content);
  const completion = useStepCompletion(taskId);
  const edit = useEditStep(taskId);
  const move = useMoveStep(taskId);
  const remove = useDeleteStep(taskId);
  const sortable = useSortableRow(step.id, !editable);
  const done = step.completed_at !== null;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = content.trim();
    if (next === "" || next === step.content) {
      setEditing(false);
      setContent(step.content);
      return;
    }
    edit.mutate({ id: step.id, content: next });
    setEditing(false);
  }

  return (
    <li
      ref={sortable.row.ref}
      style={sortable.row.style}
      className={cn(
        "group/step flex min-h-8 items-center gap-2 rounded-lg px-1 transition-colors hover:bg-muted/50",
        // The handle's menu is portalled out of the row, so while it is open neither the hover
        // nor the focus-within the row keys off still holds.
        ordering && "bg-muted/50",
        // A row being dragged has to sit above the ones it is passing, or it slides under them.
        sortable.isDragging && "relative z-20 bg-muted shadow-lg",
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={done ? `Uncomplete ${step.content}` : `Complete ${step.content}`}
        disabled={!editable}
        className="size-6 shrink-0"
        onClick={() => completion.mutate({ id: step.id, done: !done })}
      >
        {done ? (
          <CircleCheck className="size-4 text-foreground" />
        ) : (
          <Circle className="size-4 text-muted-foreground/50" />
        )}
      </Button>

      {editing ? (
        <form className="flex flex-1 items-center gap-2" onSubmit={save}>
          <Input
            autoFocus
            aria-label="Step"
            value={content}
            className="h-7 text-[0.8125rem]"
            onChange={(event) => setContent(event.target.value)}
            onBlur={() => {
              setEditing(false);
              setContent(step.content);
            }}
          />
        </form>
      ) : (
        <button
          type="button"
          disabled={!editable}
          className={cn(
            "flex-1 cursor-text px-0 py-1 text-left text-[0.8125rem] break-words",
            done && "text-muted-foreground line-through",
            // The next action is what a session opens on, so it reads as the live one.
            isNext && "font-medium",
          )}
          onClick={() => setEditing(true)}
        >
          {step.content}
        </button>
      )}

      {editable ? (
        <span
          className={cn(
            "flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within/step:opacity-100 group-hover/step:opacity-100",
            // A phone cannot hover, so on a touch screen these stand rather than hide: the
            // handle is where a drag starts, and nothing reaches it otherwise.
            "[@media(hover:none)]:opacity-100",
            ordering && "opacity-100",
          )}
        >
          <OrderMenu
            label={`Move ${step.content}`}
            open={ordering}
            handle={sortable.handle}
            onOpenChange={setOrdering}
            onMoveUp={above === undefined ? undefined : () => move(step.id, { before: above.id })}
            onMoveDown={below === undefined ? undefined : () => move(step.id, { after: below.id })}
          />
          <StepAction label={`Delete ${step.content}`} onClick={() => remove.mutate(step.id)}>
            <Trash2 className="text-destructive" />
          </StepAction>
        </span>
      ) : null}
    </li>
  );
}

export function StepList({
  taskId,
  editable = true,
  deleted = false,
  pollMs,
}: {
  taskId: string;
  editable?: boolean;
  deleted?: boolean;
  /** Set where the screen stays open on one task's steps, which is the session. */
  pollMs?: number;
}) {
  const query = useSteps(taskId, pollMs, deleted);
  const add = useAddStep(taskId);
  const move = useMoveStep(taskId);
  const [adding, setAdding] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = adding.trim();
    if (content === "" || add.isPending) {
      return;
    }
    // Cleared only once the step is actually written, and only if the field still holds what
    // was sent, so a refused request leaves the line to retry and a success cannot wipe a
    // sentence typed while it was in flight.
    add.mutate(content, {
      onSuccess: () => setAdding((current) => (current.trim() === content ? "" : current)),
    });
  }

  if (query.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-2">
        <span className="sr-only">Loading the steps</span>
        <span aria-hidden className="h-3 w-2/3 animate-pulse rounded-sm bg-muted" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const steps = query.data;
  const next = steps.find((step) => step.completed_at === null);
  const done = steps.filter((step) => step.completed_at !== null).length;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-medium text-muted-foreground">Steps</h3>
        {steps.length === 0 ? null : (
          <span className="text-xs text-muted-foreground tabular-nums">
            {done} of {steps.length} done
          </span>
        )}
      </div>

      <div className="-mx-1 flex flex-col">
        {steps.length === 0 ? null : (
          <SortableList ids={steps.map((step) => step.id)} onMove={move}>
            <ul aria-label="Steps" className="flex flex-col">
              {steps.map((step, index) => (
                <StepRow
                  key={step.id}
                  step={step}
                  above={steps[index - 1]}
                  below={steps[index + 1]}
                  taskId={taskId}
                  editable={editable}
                  isNext={step.id === next?.id}
                />
              ))}
            </ul>
          </SortableList>
        )}

        {/* Steps are added as the work reveals them, so the field asks for one and never a list. */}
        {editable ? (
          <form className="flex min-h-8 items-center gap-2 px-1" onSubmit={submit}>
            <Button
              type="submit"
              variant="ghost"
              size="icon-xs"
              aria-label="Add step"
              disabled={adding.trim() === "" || add.isPending}
              className="size-6 shrink-0"
            >
              <Plus className="size-4 text-muted-foreground" />
            </Button>
            <Input
              aria-label="Add a step"
              value={adding}
              placeholder="The next thing you can do"
              className="h-7 border-transparent bg-transparent px-0 text-[0.8125rem] focus-visible:border-transparent focus-visible:ring-0 md:text-[0.8125rem]"
              onChange={(event) => setAdding(event.target.value)}
            />
          </form>
        ) : null}
      </div>
    </section>
  );
}
