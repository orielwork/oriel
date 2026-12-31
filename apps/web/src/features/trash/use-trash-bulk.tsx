import { Flame, Undo2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  useDeleteSelectedCapturesPermanently,
  useRestoreSelectedCaptures,
} from "@/features/captures/use-capture-bulk";
import { pagedCaptures, useCaptures } from "@/features/captures/use-captures";
import type { SelectionActionSpec } from "@/features/selection/selection-bar";
import type { Selection } from "@/features/selection/use-selection";
import {
  useDeleteSelectedTasksPermanently,
  useRestoreSelectedTasks,
} from "@/features/tasks/use-task-bulk";
import { pagedTasks, useTasks } from "@/features/tasks/use-tasks";
import type { TrashView } from "./trash-href";

// What the mode can do is declared once and reached from two places, the bar above the list and
// the menu a row's right-click opens, so the screen that owns the actions hands both the same
// list. The kind not on screen is not fetched for the sake of it.
export function useTrashBulk(
  view: TrashView,
  selection: Selection,
): { ids: string[]; actions: SelectionActionSpec[]; dialog: ReactNode } {
  const captures = useCaptures("deleted", view === "captures");
  const tasks = useTasks("deleted", undefined, view === "tasks");
  const restoreCaptures = useRestoreSelectedCaptures();
  const removeCaptures = useDeleteSelectedCapturesPermanently();
  const restoreTasks = useRestoreSelectedTasks();
  const removeTasks = useDeleteSelectedTasksPermanently();
  const [confirming, setConfirming] = useState(false);

  const ids =
    view === "captures"
      ? pagedCaptures(captures.data).map((capture) => capture.id)
      : pagedTasks(tasks.data).map((task) => task.id);
  const restore = view === "captures" ? restoreCaptures : restoreTasks;
  const remove = view === "captures" ? removeCaptures : removeTasks;
  const pending = restore.isPending || remove.isPending;

  // A row can leave the list while its id is still held, so what the actions run on is the
  // selection intersected with what is actually there.
  const chosen = ids.filter((id) => selection.ids.has(id));
  const run = (call: (ids: string[]) => void) => {
    selection.end();
    call(chosen);
  };

  const actions: SelectionActionSpec[] = [
    {
      label: "Restore selected",
      icon: Undo2,
      disabled: pending || chosen.length === 0,
      onRun: () => run(restore.mutate),
    },
    {
      label: "Delete permanently",
      icon: Flame,
      destructive: true,
      disabled: pending || chosen.length === 0,
      onRun: () => setConfirming(true),
    },
  ];

  const dialog = (
    <ConfirmDialog
      open={confirming}
      title="Delete permanently?"
      confirmLabel="Delete permanently"
      onOpenChange={setConfirming}
      onConfirm={() => {
        setConfirming(false);
        run(remove.mutate);
      }}
    >
      <p className="text-foreground">
        {chosen.length} {view === "captures" ? "capture" : "task"}
        {chosen.length === 1 ? "" : "s"} go for good.
      </p>
      <p>
        {view === "captures"
          ? "Their stored payloads go with them. There is no undo and no trash."
          : "Their steps and any sessions they recorded go with them. There is no undo."}
      </p>
    </ConfirmDialog>
  );

  return { ids, actions, dialog };
}
