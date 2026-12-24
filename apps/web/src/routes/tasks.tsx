import { useSearchParams } from "react-router";
import { TaskList } from "@/features/tasks/task-list";
import { TASK_VIEWS, type TaskView } from "@/features/tasks/use-tasks";

function toView(value: string | null): TaskView {
  return TASK_VIEWS.includes(value as TaskView) ? (value as TaskView) : "today";
}

export function TasksRoute() {
  const [searchParams] = useSearchParams();

  return <TaskList view={toView(searchParams.get("view"))} />;
}
