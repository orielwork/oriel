import { useEffect, useState } from "react";
import { AddToTaskDialog } from "@/features/captures/add-to-task-dialog";
import { ProcessDialog } from "@/features/captures/process-dialog";
import { useProcessCapture } from "@/features/captures/use-capture-actions";
import { TaskDialog } from "@/features/tasks/task-dialog";
import { offerAgain, onReopen, type RefusedWork } from "./refused-work";

interface Reopened {
  work: RefusedWork;
  open: boolean;
  key: number;
}

// Mounted by the shell, because a refused form can be reopened from any screen.
export function RefusedWorkHost() {
  const [reopened, setReopened] = useState<Reopened | null>(null);
  const work = reopened?.work;
  const process = useProcessCapture(
    work === undefined || work.kind === "task" ? "inbox" : work.view,
  );

  useEffect(
    () =>
      onReopen((next) =>
        setReopened((current) => ({ work: next, open: true, key: (current?.key ?? 0) + 1 })),
      ),
    [],
  );

  if (reopened === null || work === undefined) {
    return null;
  }
  const { key, open } = reopened;
  // A save that lands late must not close the form that has since taken its place.
  const close = () =>
    setReopened((current) => (current?.key === key ? { ...current, open: false } : current));

  if (work.kind === "process") {
    return (
      <ProcessDialog
        key={key}
        capture={open ? work.capture : null}
        view={work.view}
        restored={work.tasks}
        onClose={close}
        onProcess={(capture, processing) => process.mutate({ capture, processing })}
      />
    );
  }
  if (work.kind === "add") {
    return (
      <AddToTaskDialog
        key={key}
        capture={open ? work.capture : null}
        restored={work}
        onClose={close}
        onAdd={(capture, task, description) =>
          process.mutate({ capture, processing: { task_id: task.id, description }, task })
        }
      />
    );
  }
  return (
    <TaskDialog
      key={key}
      open={open}
      restored={work.task}
      onSetAside={(task, reason = "That task is still not saved.") =>
        offerAgain(reason, { kind: "task", task })
      }
      onOpenChange={(next) => {
        if (!next) {
          close();
        }
      }}
    />
  );
}
