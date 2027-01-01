import { CircleCheck, ListChecks, ListTodo, PenLine, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useScreenNavigate } from "@/components/layout/screen-location";
import { ViewTransition } from "@/components/layout/view-transition";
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
import { SortableList } from "@/components/ui/sortable";
import type { Selection } from "@/features/selection/use-selection";
import { focusHref } from "@/features/sessions/focus-href";
import { useActiveSession } from "@/features/sessions/use-active-session";
import { useStartSession } from "@/features/sessions/use-session-actions";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { CueDialog } from "./cue-dialog";
import { PlanForDialog } from "./plan-for-dialog";
import { tasksHref } from "./task-href";
import { TaskRow } from "./task-row";
import { TaskRowsSkeleton } from "./task-skeleton";
import {
  useDeleteTask,
  useDeleteTaskPermanently,
  useMoveTask,
  usePlanTaskForDay,
  useRestoreTask,
  useSetCue,
  useTaskStatus,
  useUnplanTask,
} from "./use-task-actions";
import { pagedTasks, type Task, type TaskView, useTasks } from "./use-tasks";

const viewLabels: Record<TaskView, string> = {
  planned: "Planned",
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
      description: "Tasks you have completed or cancelled are listed here.",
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

function ListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col p-2">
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
    </div>
  );
}

export function TaskList({
  view,
  date,
  selected,
  selection,
  bulkMenu,
  hrefFor,
  onTaskGone,
}: {
  view: TaskView;
  // Only the day's list is read a day at a time; every other view has a rule of its own.
  date?: string | undefined;
  selected: string | null;
  // A list given no selection offers no box and no way into the mode.
  selection?: Selection | undefined;
  // What the mode can do belongs to the screen, so a row is handed the same actions the bar
  // draws rather than assembling a second set of its own.
  bulkMenu?: ReactNode;
  hrefFor?: ((task: Task) => string) | undefined;
  onTaskGone?: ((id: string) => void) | undefined;
}) {
  const query = useTasks(view, date);
  const status = useTaskStatus();
  const plan = usePlanTaskForDay();
  const move = useMoveTask(view, date);
  const unplan = useUnplanTask();
  const cue = useSetCue();
  const start = useStartSession();
  const session = useActiveSession();
  const navigate = useScreenNavigate();
  const remove = useDeleteTask(view);
  const restore = useRestoreTask(view);
  const removeForever = useDeleteTaskPermanently(view);
  const today = useWorkspace().data?.current_day;
  const [confirming, setConfirming] = useState<Task | null>(null);
  const [planningFor, setPlanningFor] = useState<Task | null>(null);
  const [cueing, setCueing] = useState<Task | null>(null);
  // Not knowing whether a session is running is not the same as knowing none is, and a start sent
  // during that gap is the 409 the control exists to avoid.
  const canStart = session.isSuccess && session.data === null && !start.isPending;

  // The view, the day it is read for and what the list currently is are one identity, so changing
  // tab, stepping to another day and resolving from a skeleton are all the same movement.
  const identity = `${view}:${date ?? "current"}`;

  if (query.isPending) {
    return (
      <ViewTransition id={identity} state="loading" className="p-2 pt-0">
        <TaskRowsSkeleton
          label={`Loading ${viewLabels[view].toLowerCase()}`}
          rows={7}
          leading={view !== "drafts" && view !== "deleted"}
        />
      </ViewTransition>
    );
  }

  if (query.isError) {
    return (
      <ViewTransition id={identity} state="error" className="min-h-0 flex-1">
        <ListError message={query.error.message} onRetry={() => void query.refetch()} />
      </ViewTransition>
    );
  }

  const tasks = pagedTasks(query.data);

  if (tasks.length === 0) {
    const { icon: Icon, title, description } = emptyCopy[view];

    return (
      <ViewTransition id={identity} state="empty" className="min-h-0 flex-1 p-2">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon />
            </EmptyMedia>
            <EmptyTitle>{title}</EmptyTitle>
            <EmptyDescription>{description}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </ViewTransition>
    );
  }

  // The skeleton stands on the same geometry, so the list resolving in place is a rise rather
  // than rows arriving somewhere the placeholders were not.
  return (
    <ViewTransition id={identity} state="ready" className="gap-2 p-2 pt-0">
      <SortableList ids={tasks.map((task) => task.id)} onMove={move}>
        <ul aria-label={viewLabels[view]} className="flex flex-col gap-0.5">
          {tasks.map((task, index) => (
            <TaskRow
              key={task.id}
              task={task}
              view={view}
              href={hrefFor === undefined ? tasksHref(view, task.id) : hrefFor(task)}
              selectable={selection !== undefined}
              selecting={selection?.selecting === true}
              bulkMenu={bulkMenu}
              selected={task.id === selected}
              held={selection?.ids.has(task.id) === true}
              onSelectStart={(subject) => selection?.begin(subject.id)}
              onHeldChange={(id, held) => selection?.toggle(id, held)}
              canStart={canStart}
              today={today}
              // Only the planned view is in an order anyone chose: every other list has a rule of
              // its own that reordering a row would contradict.
              onMoveUp={
                view !== "planned" || index === 0
                  ? undefined
                  : () => {
                      const above = tasks[index - 1];
                      if (above !== undefined) {
                        move(task.id, { before: above.id });
                      }
                    }
              }
              onMoveDown={
                view !== "planned" || index === tasks.length - 1
                  ? undefined
                  : () => {
                      const below = tasks[index + 1];
                      if (below !== undefined) {
                        move(task.id, { after: below.id });
                      }
                    }
              }
              // Starting a session is the one action that moves you to another screen, because the
              // session is the screen: staying on the list would leave the work out of sight.
              onStart={(subject) =>
                start.mutate(subject.id, {
                  onSuccess: () => navigate(focusHref(view)),
                })
              }
              onComplete={(subject) => status.mutate({ id: subject.id, action: "complete" })}
              onDrop={(subject) => status.mutate({ id: subject.id, action: "drop" })}
              onReopen={(subject) => status.mutate({ id: subject.id, action: "reopen" })}
              onPromote={(subject) => status.mutate({ id: subject.id, action: "promote" })}
              onPlanToday={(subject) => {
                if (today !== undefined) {
                  plan.mutate({ id: subject.id, day: today, moved: subject.planned_for !== null });
                }
              }}
              onPlanFor={setPlanningFor}
              onUnplan={(subject) => unplan.mutate(subject.id)}
              onSetCue={setCueing}
              onDelete={(subject) => {
                remove.mutate(subject.id);
                if (subject.id === selected) onTaskGone?.(subject.id);
              }}
              onRestore={(subject) => {
                restore.mutate(subject.id);
                if (subject.id === selected) onTaskGone?.(subject.id);
              }}
              onDeleteForever={setConfirming}
            />
          ))}
        </ul>
      </SortableList>

      {/* The next page arrives as more of the same rows, so what waits for it looks like rows
          too, where a spinner under the button would say only that something is happening. */}
      {query.isFetchingNextPage ? (
        <TaskRowsSkeleton label="Loading more tasks" rows={3} />
      ) : query.hasNextPage ? (
        <div className="flex justify-center py-2">
          <Button variant="outline" size="sm" onClick={() => void query.fetchNextPage()}>
            Load more
          </Button>
        </div>
      ) : null}

      <CueDialog
        task={cueing}
        onClose={() => setCueing(null)}
        onSave={(subject, trigger) => cue.mutate({ id: subject.id, trigger })}
      />

      <PlanForDialog
        open={planningFor !== null}
        // The row's menu already said which act this is, and the dialog it opened says it again:
        // a task with a day is being moved off it, not given one.
        title={
          planningFor?.planned_for === null || planningFor === null
            ? "Plan for a day"
            : "Move to another day"
        }
        subject={planningFor?.title ?? ""}
        value={planningFor?.planned_for ?? null}
        today={today}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setPlanningFor(null);
          }
        }}
        onPick={(day) => {
          if (planningFor !== null) {
            plan.mutate({ id: planningFor.id, day, moved: planningFor.planned_for !== null });
            setPlanningFor(null);
          }
        }}
      />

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
            if (confirming.id === selected) onTaskGone?.(confirming.id);
            setConfirming(null);
          }
        }}
      >
        {/* The steps and sessions go with it, so the question names them rather than leaving the
            user to find out afterwards. */}
        <p>
          This task goes for good, with its steps and any sessions it recorded. There is no undo and
          no trash.
        </p>
      </ConfirmDialog>
    </ViewTransition>
  );
}
