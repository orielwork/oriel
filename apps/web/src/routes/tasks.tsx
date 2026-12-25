import { CalendarRange } from "lucide-react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { PlanMode } from "@/features/tasks/plan-mode";
import { TaskPage, TaskSheet } from "@/features/tasks/task-detail";
import { TaskList } from "@/features/tasks/task-list";
import { isCalendarDate } from "@/features/tasks/use-plan";
import { TASK_VIEWS, type TaskView } from "@/features/tasks/use-tasks";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DESKTOP_QUERY } from "@/lib/sidebar-preference";

function toView(value: string | null): TaskView {
  return TASK_VIEWS.includes(value as TaskView) ? (value as TaskView) : "planned";
}

export function TasksRoute() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const view = toView(searchParams.get("view"));
  const selected = searchParams.get("task");
  // The workspace decides what today is; a deep link naming something else never opens.
  const workspace = useWorkspace();
  const today = workspace.data?.current_day;
  const asked = searchParams.get("plan");
  const planning = isCalendarDate(asked) ? asked : null;

  if (selected !== null && !isDesktop) {
    return <TaskPage id={selected} view={view} />;
  }

  // Replacing rather than pushing, so Back does not reopen the planner just closed.
  function setPlan(day: string | null) {
    const next = new URLSearchParams(searchParams);
    if (day === null) {
      next.delete("plan");
    } else {
      next.set("plan", day);
    }
    setSearchParams(next, { replace: true });
  }

  return (
    <>
      {view === "planned" ? (
        <div className="flex justify-end px-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            disabled={today === undefined || workspace.isFetching}
            // A tab left open past midnight holds a stale day, and nothing refetches the workspace
            // on its own, so the planner asks again before it decides which day it is opening.
            onClick={async () => {
              const fresh = await workspace.refetch();
              if (fresh.isSuccess) {
                setPlan(fresh.data.current_day);
              }
            }}
          >
            <CalendarRange />
            Plan the day
          </Button>
        </div>
      ) : null}

      <TaskList view={view} selected={selected} />
      {isDesktop ? <TaskSheet id={selected} view={view} /> : null}
      {planning === null ? null : (
        <PlanMode day={planning} onDayChange={setPlan} onClose={() => setPlan(null)} />
      )}
    </>
  );
}
