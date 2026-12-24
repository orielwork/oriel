import { useSearchParams } from "react-router";
import { TaskPage, TaskSheet } from "@/features/tasks/task-detail";
import { TaskList } from "@/features/tasks/task-list";
import { TASK_VIEWS, type TaskView } from "@/features/tasks/use-tasks";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DESKTOP_QUERY } from "@/lib/sidebar-preference";

function toView(value: string | null): TaskView {
  return TASK_VIEWS.includes(value as TaskView) ? (value as TaskView) : "planned";
}

export function TasksRoute() {
  const [searchParams] = useSearchParams();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const view = toView(searchParams.get("view"));
  const selected = searchParams.get("task");

  if (selected !== null && !isDesktop) {
    return <TaskPage id={selected} view={view} />;
  }

  return (
    <>
      <TaskList view={view} selected={selected} />
      {isDesktop ? <TaskSheet id={selected} view={view} /> : null}
    </>
  );
}
