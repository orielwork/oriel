import { CalendarRange } from "lucide-react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { PlanMode } from "@/features/tasks/plan-mode";
import { TaskPage, TaskSheet } from "@/features/tasks/task-detail";
import { TaskList } from "@/features/tasks/task-list";
import { TASK_VIEWS, type TaskView } from "@/features/tasks/use-tasks";
import { browserDay } from "@/features/tasks/use-workspace-day";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DESKTOP_QUERY } from "@/lib/sidebar-preference";

function toView(value: string | null): TaskView {
  return TASK_VIEWS.includes(value as TaskView) ? (value as TaskView) : "today";
}

export function TasksRoute() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const view = toView(searchParams.get("view"));
  const selected = searchParams.get("task");
  const planning = searchParams.get("plan");

  if (selected !== null && !isDesktop) {
    return <TaskPage id={selected} view={view} />;
  }

  function setPlan(day: string | null) {
    const next = new URLSearchParams(searchParams);
    if (day === null) {
      next.delete("plan");
    } else {
      next.set("plan", day);
    }
    setSearchParams(next, { replace: day !== null });
  }

  return (
    <>
      {view === "today" ? (
        <div className="flex justify-end px-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => setPlan(browserDay())}>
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
