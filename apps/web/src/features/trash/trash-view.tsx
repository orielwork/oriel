import type { ReactNode } from "react";
import { CaptureList } from "@/features/captures/capture-list";
import type { Selection } from "@/features/selection/use-selection";
import { TaskList } from "@/features/tasks/task-list";
import { trashHref, type TrashView as View } from "./trash-href";

// Each kind gets its own list rather than two sections stacked in one scroll: a capture and a
// task answer to different actions, and a heading above each half made the trash read as two
// half-trashes that happened to share a screen.
export function TrashView({
  view,
  selected,
  selection,
  bulkMenu,
  onItemGone,
}: {
  view: View;
  selected: string | null;
  selection: Selection;
  bulkMenu?: ReactNode;
  onItemGone?: ((id: string) => void) | undefined;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {view === "captures" ? (
        <CaptureList
          view="deleted"
          selected={selected}
          selection={selection}
          bulkMenu={bulkMenu}
          hrefFor={(capture) => trashHref("captures", capture.id)}
          onCaptureGone={onItemGone}
        />
      ) : (
        <TaskList
          view="deleted"
          selected={selected}
          selection={selection}
          bulkMenu={bulkMenu}
          hrefFor={(task) => trashHref("tasks", task.id)}
          onTaskGone={onItemGone}
        />
      )}
    </div>
  );
}
