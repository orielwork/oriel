import { Check, CirclePause, CirclePlay, Plus, Square, TriangleAlert } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Markdown } from "@/components/ui/markdown";
import { Textarea } from "@/components/ui/textarea";
import { useAddStep, useStepCompletion, useSteps } from "@/features/tasks/use-steps";
import { useTask } from "@/features/tasks/use-task";
import { cn } from "@/lib/utils";
import { elapsedSince, sessionStates } from "./display";
import { POLL_MS, type Session } from "./use-active-session";
import { useSessionEvent } from "./use-session-actions";

function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <p role="timer" aria-label="Elapsed" className="text-4xl font-medium tabular-nums">
      {elapsedSince(startedAt, now)}
    </p>
  );
}

function InterruptDialog({
  open,
  pending,
  onOpenChange,
  onInterrupt,
}: {
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onInterrupt: (note: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");

  // Cleared and closed only once the note is written, because what was typed is the whole point
  // of the dialog and a refused request should leave it there to send again.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await onInterrupt(note.trim());
    } catch {
      return;
    }
    setNote("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>What interrupted you?</DialogTitle>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          {/* The note becomes a capture, so the interruption leaves the session rather than
              asking to be dealt with now. */}
          <Textarea
            autoFocus
            aria-label="Note"
            value={note}
            placeholder="It goes to the inbox, to deal with later"
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline" size="sm" type="button">
                Cancel
              </Button>
            </DialogClose>
            <Button size="sm" type="submit" disabled={pending}>
              Interrupt
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddStep({ taskId }: { taskId: string }) {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState("");
  const add = useAddStep(taskId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = content.trim();
    if (next === "" || add.isPending) {
      return;
    }
    add.mutate(next, {
      onSuccess: () => {
        setContent((current) => (current.trim() === next ? "" : current));
        setOpen(false);
      },
    });
  }

  // A field that is always open is a list asking to be filled in, which is the planning ritual a
  // session exists to avoid, so the step is asked for only once there is one to write down.
  if (!open) {
    return (
      <Button variant="ghost" size="sm" className="self-start" onClick={() => setOpen(true)}>
        <Plus />
        Add a step
      </Button>
    );
  }

  return (
    <form onSubmit={submit}>
      <Input
        autoFocus
        aria-label="Add a step"
        value={content}
        placeholder="The next thing you can do"
        onChange={(event) => setContent(event.target.value)}
        onBlur={() => {
          if (content.trim() === "") {
            setOpen(false);
          }
        }}
      />
    </form>
  );
}

function Steps({ taskId }: { taskId: string }) {
  const query = useSteps(taskId, POLL_MS);
  const completion = useStepCompletion(taskId);
  const steps = query.data;

  // A failed poll keeps whatever was last read, because the step being added underneath it is
  // worth more than the news that one refresh did not land.
  if (steps === undefined) {
    return query.isError ? (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    ) : (
      <div aria-busy className="flex flex-col gap-2">
        <span className="sr-only">Loading the steps</span>
        <span aria-hidden className="h-5 w-2/3 animate-pulse rounded-sm bg-muted" />
      </div>
    );
  }

  const incomplete = steps.filter((step) => step.completed_at === null);
  const [current, ...later] = incomplete;
  const done = steps.length - incomplete.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 className="text-xs text-muted-foreground">Now</h2>
        {current === undefined ? (
          // Completing the last step leaves the task open, so this is a resting state and not an
          // error: the session goes on until it is ended.
          <p className="text-[15px] text-muted-foreground">No step left.</p>
        ) : (
          <div className="flex items-start gap-2">
            <Button
              variant="outline"
              size="xs"
              className="mt-1 shrink-0"
              aria-label={`Complete ${current.content}`}
              onClick={() => completion.mutate({ id: current.id, done: true })}
            >
              <Check />
              Done
            </Button>
            <p className="text-[15px] font-medium break-words">{current.content}</p>
          </div>
        )}
      </div>

      {later.length === 0 ? null : (
        <div className="flex flex-col gap-1">
          <h2 className="text-xs text-muted-foreground">Then</h2>
          <ul aria-label="Later steps" className="flex flex-col gap-1">
            {later.map((step) => (
              <li key={step.id} className="text-[13px] text-muted-foreground break-words">
                {step.content}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Finished steps are counted rather than listed: they are no longer the work, and the
          screen is meant to hold only what is. */}
      {done === 0 ? null : (
        <p className="text-xs text-muted-foreground">
          {done} {done === 1 ? "step" : "steps"} done
        </p>
      )}

      {query.isError ? (
        <p className="text-xs text-muted-foreground">These steps may be out of date.</p>
      ) : null}

      <AddStep taskId={taskId} />
    </div>
  );
}

function TaskBody({ taskId }: { taskId: string }) {
  const query = useTask(taskId);
  const task = query.data;

  if (task === undefined) {
    return query.isError ? (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    ) : (
      <div aria-busy className="flex flex-col gap-2">
        <span className="sr-only">Loading the task</span>
        <span aria-hidden className="h-4 w-1/2 animate-pulse rounded-sm bg-muted" />
      </div>
    );
  }

  const description = task.description ?? "";

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-medium break-words">{task.title}</h1>
      <Steps taskId={task.id} />
      {description.trim() === "" ? null : (
        <div className="flex flex-col gap-1 border-t pt-4">
          <h2 className="text-xs text-muted-foreground">Description</h2>
          <Markdown>{description}</Markdown>
        </div>
      )}
    </div>
  );
}

export function FocusSession({ session }: { session: Session }) {
  const [interrupting, setInterrupting] = useState(false);
  const event = useSessionEvent(session.id, session.task_id);
  const state = sessionStates[session.state];
  const paused = session.state === "break" || session.state === "interrupted";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-1">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", state.dot)} />
          {state.label}
        </p>
        <Elapsed startedAt={session.started_at} />
      </div>

      <TaskBody taskId={session.task_id} />

      <div className="flex flex-wrap gap-2 border-t pt-4">
        {paused ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => event.mutate({ type: "resume" })}
            disabled={event.isPending}
          >
            <CirclePlay />
            Resume
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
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
              onClick={() => setInterrupting(true)}
              disabled={event.isPending}
            >
              <TriangleAlert />
              Interrupt
            </Button>
          </>
        )}

        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={() => event.mutate({ type: "end" })}
          disabled={event.isPending}
        >
          <Square />
          End
        </Button>
        <Button
          size="sm"
          onClick={() => event.mutate({ type: "end", complete_task: true })}
          disabled={event.isPending}
        >
          <Check />
          End and complete
        </Button>
      </div>

      <InterruptDialog
        open={interrupting}
        pending={event.isPending}
        onOpenChange={setInterrupting}
        onInterrupt={(note) =>
          event.mutateAsync(note === "" ? { type: "interrupt" } : { type: "interrupt", note })
        }
      />
    </div>
  );
}
