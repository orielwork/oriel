import { Check, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  type Step,
  useAddStep,
  useDeleteStep,
  useEditStep,
  useStepCompletion,
  useSteps,
} from "./use-steps";

function StepRow({ step, isNext, taskId }: { step: Step; isNext: boolean; taskId: string }) {
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(step.content);
  const completion = useStepCompletion(taskId);
  const edit = useEditStep(taskId);
  const remove = useDeleteStep(taskId);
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
    <li className="group/step flex items-start gap-2">
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={done ? `Uncomplete ${step.content}` : `Complete ${step.content}`}
        className="mt-0.5"
        onClick={() => completion.mutate({ id: step.id, done: !done })}
      >
        <Check className={cn(done ? "text-foreground" : "text-muted-foreground/40")} />
      </Button>

      {editing ? (
        <form className="flex flex-1 items-center gap-2" onSubmit={save}>
          <Input
            autoFocus
            aria-label="Step"
            value={content}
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
          className={cn(
            "flex-1 cursor-text px-0 text-left text-[13px] break-words",
            done && "text-muted-foreground line-through",
            // The next action is what a session opens on, so it reads as the live one.
            isNext && "font-medium",
          )}
          onClick={() => setEditing(true)}
        >
          {step.content}
        </button>
      )}

      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Delete ${step.content}`}
        className="transition-opacity md:opacity-0 md:group-focus-within/step:opacity-100 md:group-hover/step:opacity-100"
        onClick={() => remove.mutate(step.id)}
      >
        <Trash2 className="text-muted-foreground" />
      </Button>
    </li>
  );
}

export function StepList({ taskId }: { taskId: string }) {
  const query = useSteps(taskId);
  const add = useAddStep(taskId);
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

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs text-muted-foreground">Steps</h3>

      {steps.length === 0 ? null : (
        <ul aria-label="Steps" className="flex flex-col gap-1">
          {steps.map((step) => (
            <StepRow key={step.id} step={step} taskId={taskId} isNext={step.id === next?.id} />
          ))}
        </ul>
      )}

      {/* Steps are added as the work reveals them, so the field asks for one and never a list. */}
      <form onSubmit={submit}>
        <Input
          aria-label="Add a step"
          value={adding}
          placeholder="The next thing you can do"
          onChange={(event) => setAdding(event.target.value)}
        />
      </form>
    </div>
  );
}
