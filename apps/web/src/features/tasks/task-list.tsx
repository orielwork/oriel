import { CircleCheck, ListChecks, ListTodo, PenLine, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useActiveSession } from "@/features/sessions/use-active-session";
import { useStartSession } from "@/features/sessions/use-session-actions";
import { focusScreen } from "@/routes/screens";
import { TaskRow } from "./task-row";
import { useDeleteTaskPermanently, useRestoreTask, useTaskStatus } from "./use-task-actions";
import { pagedTasks, type Task, type TaskView, useTasks } from "./use-tasks";

const viewLabels: Record<TaskView, string> = {
  planned: "Today",
  backlog: "Backlog",
  done: "Done",
  drafts: "Drafts",
  deleted: "Deleted",
};

const emptyCopy: Record<TaskView, { icon: typeof ListChecks; title: string; description: string }> =
  {
    planned: {
      icon: ListChecks,
      title: "Nothing planned for today",
      description: "Plan a task from the backlog when you are ready to decide what today holds.",
    },
    backlog: {
      icon: ListTodo,
      title: "The backlog is empty",
      description: "Tasks waiting for a day are listed here, newest first.",
    },
    done: {
      icon: CircleCheck,
      title: "Nothing finished yet",
      description: "Tasks you have completed or dropped are listed here.",
    },
    drafts: {
      icon: PenLine,
      title: "No drafts",
      description: "A task set aside before it was ready waits here, out of every working view.",
    },
    deleted: {
      icon: TriangleAlert,
      title: "The trash is empty",
      description: "Deleted tasks stay here until you remove them for good.",
    },
  };

function Skeleton() {
  return (
    <div aria-busy className="flex flex-col gap-1 p-2">
      <span className="sr-only">Loading tasks</span>
      {[0, 1, 2, 3].map((row) => (
        <span key={row} className="flex h-11 items-center px-2">
          <span aria-hidden className="h-3 w-full animate-pulse rounded-sm bg-muted" />
        </span>
      ))}
    </div>
  );
}

function ListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TriangleAlert />
        </EmptyMedia>
        <EmptyTitle>Could not load the list</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
}

export function TaskList({ view, selected }: { view: TaskView; selected: string | null }) {
  const query = useTasks(view);
  const status = useTaskStatus();
  const start = useStartSession();
  const session = useActiveSession();
  const navigate = useNavigate();
  const restore = useRestoreTask();
  const removeForever = useDeleteTaskPermanently();
  const [confirming, setConfirming] = useState<Task | null>(null);
  const [params] = useSearchParams();
  const q = (params.get("q") ?? "").trim().toLowerCase();
  // Not knowing whether a session is running is not the same as knowing none is, and a start sent
  // during that gap is the 409 the control exists to avoid.
  const canStart = session.isSuccess && session.data === null && !start.isPending;

  if (query.isPending) {
    return <Skeleton />;
  }

  if (query.isError) {
    return <ListError message={query.error.message} onRetry={() => void query.refetch()} />;
  }

  const tasks = pagedTasks(query.data);
  const visible = q ? tasks.filter((task) => task.title.toLowerCase().includes(q)) : tasks;

  if (visible.length === 0) {
    if (q && tasks.length > 0) {
      return (
        <div className="flex flex-col gap-2 p-2">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ListTodo />
              </EmptyMedia>
              <EmptyTitle>No matches</EmptyTitle>
              <EmptyDescription>No loaded tasks match this filter.</EmptyDescription>
            </EmptyHeader>
          </Empty>
          {query.hasNextPage ? (
            <div className="flex justify-center py-2">
              <Button
                variant="outline"
                size="sm"
                aria-busy={query.isFetchingNextPage}
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                Load more
              </Button>
            </div>
          ) : null}
        </div>
      );
    }
    const { icon: Icon, title, description } = emptyCopy[view];

    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription>{description}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-2 p-2">
      <ul aria-label={viewLabels[view]} className="flex flex-col gap-0.5">
        {visible.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            view={view}
            selected={task.id === selected}
            canStart={canStart}
            // Starting a session is the one action that moves you to another screen, because the
            // session is the screen: staying on the list would leave the work out of sight.
            onStart={(subject) =>
              start.mutate(subject.id, {
                onSuccess: () => void navigate(focusScreen.path),
              })
            }
            onComplete={(subject) => status.mutate({ id: subject.id, action: "complete" })}
            onDrop={(subject) => status.mutate({ id: subject.id, action: "drop" })}
            onReopen={(subject) => status.mutate({ id: subject.id, action: "reopen" })}
            onPromote={(subject) => status.mutate({ id: subject.id, action: "promote" })}
            onRestore={(subject) => restore.mutate(subject.id)}
            onDeleteForever={setConfirming}
          />
        ))}
      </ul>

      {query.hasNextPage ? (
        <div className="flex justify-center py-2">
          <Button
            variant="outline"
            size="sm"
            aria-busy={query.isFetchingNextPage}
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            Load more
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirming !== null}
        title="Delete permanently?"
        confirmLabel="Delete permanently"
        onOpenChange={(open) => {
          if (!open) {
            setConfirming(null);
          }
        }}
        onConfirm={() => {
          if (confirming !== null) {
            removeForever.mutate(confirming.id);
            setConfirming(null);
          }
        }}
      >
        {/* The steps and sessions go with it, so the question names them rather than leaving the
            user to find out afterwards. */}
        <p className="text-sm text-muted-foreground">
          "{confirming?.title}" goes for good, with its steps and any sessions it recorded. This
          cannot be undone.
        </p>
      </ConfirmDialog>
    </div>
  );
}
