import { ArrowLeft, X } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Markdown } from "@/components/ui/markdown";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StepList } from "./step-list";
import { useTask } from "./use-task";
import type { TaskView } from "./use-tasks";

export function tasksHref(view: TaskView, task?: string, q?: string): string {
  const params = new URLSearchParams();
  if (view !== "planned") {
    params.set("view", view);
  }
  if (q) {
    params.set("q", q);
  }
  if (task !== undefined) {
    params.set("task", task);
  }
  const query = params.toString();
  return query === "" ? "/tasks" : `/tasks?${query}`;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-b-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-[13px]">{children}</dd>
    </div>
  );
}

function TaskBody({ id }: { id: string }) {
  const query = useTask(id);

  if (query.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-2">
        <span className="sr-only">Loading the task</span>
        <span aria-hidden className="h-3 w-3/4 animate-pulse rounded-sm bg-muted" />
        <span aria-hidden className="h-3 w-1/2 animate-pulse rounded-sm bg-muted" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const task = query.data;

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-sm font-medium">{task.title}</h2>

      {task.description === null || task.description.trim() === "" ? (
        <p className="text-sm text-muted-foreground">No description.</p>
      ) : (
        <Markdown>{task.description}</Markdown>
      )}

      <StepList taskId={task.id} />

      <dl className="flex flex-col">
        <Field label="Status">{task.status}</Field>
        {/* Read from the first incomplete step rather than stored, so it follows the list. */}
        <Field label="Next action">{task.next_action ?? "None outstanding"}</Field>
        {task.planned_for === null ? null : <Field label="Planned for">{task.planned_for}</Field>}
        {task.deadline === null ? null : <Field label="Deadline">{task.deadline}</Field>}
        {task.trigger === null ? null : <Field label="Cue">{task.trigger}</Field>}
      </dl>
    </div>
  );
}

export function TaskPage({ id, view }: { id: string; view: TaskView }) {
  const [params] = useSearchParams();
  const q = params.get("q")?.trim() || undefined;
  return (
    <div className="flex flex-col gap-4 p-4">
      <Link
        to={tasksHref(view, undefined, q)}
        className="flex w-fit items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Tasks
      </Link>
      <TaskBody id={id} />
    </div>
  );
}

export function TaskSheet({ id, view }: { id: string | null; view: TaskView }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const q = params.get("q")?.trim() || undefined;
  const shown = useRef<string | null>(null);
  const openedFrom = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  // Radix hands focus back to a DialogTrigger, and a row link opens this sheet instead.
  if (id !== null && !wasOpen.current) {
    openedFrom.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  wasOpen.current = id !== null;
  if (id !== null) {
    shown.current = id;
  }
  const subject = shown.current;

  return (
    <Dialog
      open={id !== null}
      onOpenChange={(open) => {
        if (!open) {
          navigate(tasksHref(view, undefined, q), { replace: true });
        }
      }}
    >
      {subject === null ? null : (
        <DialogContent
          key={subject}
          ref={panel}
          tabIndex={-1}
          variant="sheet"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            panel.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            openedFrom.current?.focus();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <DialogTitle>Task</DialogTitle>
            <Tooltip>
              <TooltipTrigger asChild>
                <DialogClose asChild>
                  <Button variant="ghost" size="icon-xs" aria-label="Close">
                    <X />
                  </Button>
                </DialogClose>
              </TooltipTrigger>
              <TooltipContent>Close</TooltipContent>
            </Tooltip>
          </div>
          <TaskBody id={subject} />
        </DialogContent>
      )}
    </Dialog>
  );
}
