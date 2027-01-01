import {
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  CircleCheck,
  CircleFadingArrowUp,
  CircleSlash,
  Trash2,
  Undo2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { DetailPage, DetailPane, DetailPanePlaceholder } from "@/components/layout/detail-pane";
import { ScreenHeader } from "@/components/layout/screen-header";
import { useScreenNavigate } from "@/components/layout/screen-location";
import { PANE, SplitHandle, useSplitPane } from "@/components/layout/split-view";
import { useWorkspaceChrome } from "@/components/layout/workspace-layout";
import { CloseMenu } from "@/features/close/close-menu";
import {
  type SelectionActionSpec,
  SelectionBar,
  SelectionRowMenu,
} from "@/features/selection/selection-bar";
import { useSelection } from "@/features/selection/use-selection";
import { DayNav } from "@/features/tasks/day-nav";
import { PlanForDialog } from "@/features/tasks/plan-for-dialog";
import { TaskBody, TaskDetailActions } from "@/features/tasks/task-detail";
import { tasksHref } from "@/features/tasks/task-href";
import { TaskList } from "@/features/tasks/task-list";
import { isCalendarDate } from "@/features/tasks/use-plan";
import {
  useCompleteSelected,
  useDropSelected,
  usePlanSelectedForDay,
  usePromoteSelected,
  useReopenSelectedTasks,
  useTrashSelectedTasks,
  useUnplanSelected,
} from "@/features/tasks/use-task-bulk";
import {
  pagedTasks,
  TASK_VIEWS,
  type Task,
  type TaskView,
  useTasks,
} from "@/features/tasks/use-tasks";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { cn } from "@/lib/utils";

function toView(value: string | null): TaskView {
  return TASK_VIEWS.includes(value as TaskView) ? (value as TaskView) : "planned";
}

const viewLabels: Record<TaskView, string> = {
  planned: "Planned",
  backlog: "Backlog",
  done: "Done",
  drafts: "Drafts",
  deleted: "Deleted",
};

// Escape belongs to whatever is being typed into before it belongs to the screen.
function inAField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

export function TasksRoute() {
  const chrome = useWorkspaceChrome();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useScreenNavigate();
  const split = useSplitPane();
  const view = toView(searchParams.get("view"));
  const selected = searchParams.get("task");
  const today = useWorkspace().data?.current_day;
  // A deep link is not a promise that the value is a day, and only the day's list is read a day
  // at a time: everywhere else the parameter is ignored rather than argued with.
  const asked = searchParams.get("date");
  const day = view === "planned" && isCalendarDate(asked) ? asked : today;
  // The list asks for a date only when it is not the workspace's own day, so the cache key for
  // today's plan stays the one every other screen already shares.
  const date = day === undefined || day === today ? undefined : day;
  const selection = useSelection(date === undefined ? view : `${view}:${date}`);
  const tasks = pagedTasks(useTasks(view, date).data);
  const complete = useCompleteSelected();
  const plan = usePlanSelectedForDay();
  const unplan = useUnplanSelected();
  const drop = useDropSelected();
  const reopen = useReopenSelectedTasks();
  const promote = usePromoteSelected();
  const trash = useTrashSelectedTasks();
  // Held while the picker is open, because ending the mode takes the bar the action was pressed
  // on with it and the rows would no longer be there to read back.
  const [planningFor, setPlanningFor] = useState<string[] | null>(null);

  // Replacing rather than pushing: moving through the days is browsing one screen, and Back
  // should leave it rather than walk every day you looked at.
  function setDay(next: string) {
    const params = new URLSearchParams(searchParams);
    if (next === today) {
      params.delete("date");
    } else {
      params.set("date", next);
    }
    // A task open from another day has nothing to do with the one being moved to.
    params.delete("task");
    setSearchParams(params, { replace: true });
  }

  const close = () => navigate(tasksHref(view, undefined, date), { replace: true });

  // What an action runs on is the selection intersected with the rows that can take it: a held
  // draft is not a reason to refuse completing the open tasks held beside it.
  const chosen = (eligible: (task: Task) => boolean) =>
    tasks.filter((task) => selection.ids.has(task.id) && eligible(task));
  const live = (task: Task) => task.deleted_at === null;
  const open = (task: Task) => live(task) && task.status === "open";
  const finished = (task: Task) =>
    live(task) && (task.status === "done" || task.status === "dropped");
  const draft = (task: Task) => live(task) && task.status === "draft";
  const unplanned = (task: Task) => open(task) && today !== undefined && task.planned_for !== today;
  const dated = (task: Task) => open(task) && task.planned_for !== null;

  const run = (rows: Task[], call: (ids: string[]) => void) => {
    if (rows.length === 0) {
      return;
    }
    const ids = rows.map((task) => task.id);
    selection.end();
    if (selected !== null && ids.includes(selected)) {
      close();
    }
    call(ids);
  };

  useEffect(() => {
    if (!selection.selecting && selected === null) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || inAField(event.target)) {
        return;
      }
      // The mode is the nearer thing to leave: whatever was open was open before it started.
      if (selection.selecting) {
        selection.end();
        return;
      }
      navigate(tasksHref(view, undefined, date), { replace: true });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection, selected, navigate, view, date]);

  const bulkActions: SelectionActionSpec[] = [
    ...(chosen(open).length > 0
      ? [
          {
            label: "Complete selected",
            icon: CircleCheck,
            disabled: complete.isPending,
            onRun: () => run(chosen(open), complete.mutate),
          },
        ]
      : []),
    ...(today !== undefined && chosen(unplanned).length > 0
      ? [
          {
            label: "Move to today",
            icon: CalendarPlus,
            disabled: plan.isPending,
            onRun: () => {
              const rows = chosen(unplanned);
              if (rows.length === 0) {
                return;
              }
              const ids = rows.map((task) => task.id);
              selection.end();
              plan.mutate({ ids, day: today });
            },
          },
        ]
      : []),
    // Any open task can be put on any day, where moving to today is only offered to the ones not
    // already on it.
    ...(chosen(open).length > 0
      ? [
          {
            label: "Move to a day",
            icon: CalendarDays,
            disabled: plan.isPending,
            onRun: () => setPlanningFor(chosen(open).map((task) => task.id)),
          },
        ]
      : []),
    // The other half of giving a group a day, and the way a passed day is emptied by hand now
    // that only the workspace's own day can be closed.
    ...(chosen(dated).length > 0
      ? [
          {
            label: "Take off the day",
            icon: CalendarOff,
            disabled: unplan.isPending,
            onRun: () => run(chosen(dated), unplan.mutate),
          },
        ]
      : []),
    ...(chosen(open).length > 0
      ? [
          {
            label: "Cancel selected",
            icon: CircleSlash,
            disabled: drop.isPending,
            onRun: () => run(chosen(open), drop.mutate),
          },
        ]
      : []),
    ...(chosen(finished).length > 0
      ? [
          {
            label: "Reopen selected",
            icon: Undo2,
            disabled: reopen.isPending,
            onRun: () => run(chosen(finished), reopen.mutate),
          },
        ]
      : []),
    ...(chosen(draft).length > 0
      ? [
          {
            label: "Promote selected",
            icon: CircleFadingArrowUp,
            disabled: promote.isPending,
            onRun: () => run(chosen(draft), promote.mutate),
          },
        ]
      : []),
    {
      label: "Delete to trash",
      icon: Trash2,
      destructive: true,
      disabled: trash.isPending || chosen(live).length === 0,
      onRun: () => run(chosen(live), trash.mutate),
    },
  ];

  const selectionBar = (
    <SelectionBar selection={selection} ids={tasks.map((task) => task.id)} actions={bulkActions} />
  );

  const header = (
    <ScreenHeader
      {...chrome}
      // Closing is the day's own action rather than a row's, so it sits where the Inbox keeps
      // Clear processed. Only the workspace's day can be closed, so a day being browsed carries
      // no menu at all.
      titleAction={
        view === "planned" && day !== undefined && day === today ? (
          <CloseMenu day={day} openIds={tasks.map((task) => task.id)} />
        ) : undefined
      }
      // The day the list is read from stands where the screen's own action does, because on the
      // Planned view it is the one control the whole list answers to.
      headerActions={
        view === "planned" && day !== undefined ? (
          <DayNav day={day} today={today} onDayChange={setDay} />
        ) : undefined
      }
      tabRow={selection.selecting ? selectionBar : undefined}
    />
  );

  const planForDialog = (
    <PlanForDialog
      open={planningFor !== null}
      subject={
        planningFor === null || planningFor.length === 1
          ? (tasks.find((task) => task.id === planningFor?.[0])?.title ?? "")
          : `${planningFor.length} tasks`
      }
      value={null}
      today={today}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          setPlanningFor(null);
        }
      }}
      onPick={(picked) => {
        const ids = planningFor;
        setPlanningFor(null);
        if (ids !== null && ids.length > 0) {
          selection.end();
          plan.mutate({ ids, day: picked });
        }
      }}
    />
  );

  const listPane = (
    <>
      {header}
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <TaskList
          view={view}
          date={date}
          selected={selected}
          selection={selection}
          bulkMenu={<SelectionRowMenu selection={selection} actions={bulkActions} />}
          onTaskGone={(id) => {
            // A row that has left the list takes its hold on the selection with it, or the bar
            // goes on counting something that is no longer there.
            selection.release(id);
            close();
          }}
        />
      </main>
      {planForDialog}
    </>
  );

  if (selected !== null && !split.canSplit) {
    return (
      <DetailPage
        toggle={chrome.toggle}
        trail={[{ to: tasksHref(view, undefined, date), label: viewLabels[view] }]}
        actions={<TaskDetailActions id={selected} view={view} onGone={close} />}
      >
        <div className="p-4">
          <TaskBody id={selected} view={view} onGone={close} />
        </div>
      </DetailPage>
    );
  }

  if (!split.canSplit) {
    return <div className={cn(PANE, "flex-1")}>{listPane}</div>;
  }

  return (
    <div ref={split.containerRef} className="flex min-h-0 flex-1">
      <div className={cn(PANE, "min-w-0 flex-1")}>{listPane}</div>
      <SplitHandle split={split} />
      <section
        aria-label="Details"
        style={{ width: split.detailWidth }}
        className={cn(PANE, "shrink-0")}
      >
        <DetailPane
          actions={
            selected === null ? undefined : (
              <TaskDetailActions id={selected} view={view} onGone={close} />
            )
          }
        >
          {selected === null ? (
            <DetailPanePlaceholder>Select a task to see its details.</DetailPanePlaceholder>
          ) : (
            <div className="p-4">
              <TaskBody id={selected} view={view} onGone={close} />
            </div>
          )}
        </DetailPane>
      </section>
    </div>
  );
}
