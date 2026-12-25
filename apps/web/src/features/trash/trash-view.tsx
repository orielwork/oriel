import { Trash2 } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { CaptureList } from "@/features/captures/capture-list";
import { pagedCaptures, useCaptures } from "@/features/captures/use-captures";
import { TaskList } from "@/features/tasks/task-list";
import { pagedTasks, useTasks } from "@/features/tasks/use-tasks";
import { useWorkspace } from "@/features/workspace/use-workspace";

// The trash holds two kinds of record and the workspace decides how long it holds them, so the
// retention is read rather than described: a workspace that purges nothing must not be told it does.
function Retention() {
  const days = useWorkspace().data?.purge_after_days;

  if (days === undefined) {
    return null;
  }

  return (
    <p className="px-2 text-xs text-muted-foreground">
      {days === null
        ? "Nothing here is removed on a timer. Deleting permanently is the only thing that is final."
        : `Anything here is removed for good ${days} days after it was deleted.`}
    </p>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h2 className="px-2 text-xs font-medium text-muted-foreground">{label}</h2>
      {children}
    </section>
  );
}

export function TrashView({ selected }: { selected: string | null }) {
  const captures = useCaptures("deleted");
  const tasks = useTasks("deleted");

  // Both lists read the same cache entries they render from, so asking here costs no request and
  // only decides whether a section is worth a heading of its own.
  const noCaptures = pagedCaptures(captures.data).length === 0;
  const noTasks = pagedTasks(tasks.data).length === 0;
  const showCaptures = !noCaptures || captures.isPending || captures.isError;
  const showTasks = !noTasks || tasks.isPending || tasks.isError;

  // One empty state for an empty trash, rather than each list answering for its own half and
  // stacking two panels that say the same thing. The retention outlives it, because what happens
  // to the next thing deleted is worth knowing when there is nothing here yet.
  if (!showCaptures && !showTasks) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 py-2">
        <Retention />
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Trash2 />
            </EmptyMedia>
            <EmptyTitle>The trash is empty</EmptyTitle>
            <EmptyDescription>
              Deleted captures and tasks wait here, and can be put back at any time.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 py-2">
      <Retention />
      {showCaptures ? (
        <Section label="Captures">
          <CaptureList view="deleted" selected={selected} />
        </Section>
      ) : null}
      {showTasks ? (
        <Section label="Tasks">
          <TaskList view="deleted" selected={null} />
        </Section>
      ) : null}
    </div>
  );
}
