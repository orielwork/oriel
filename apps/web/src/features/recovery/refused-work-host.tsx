import { useEffect, useRef, useState } from "react";
import { AddToTaskDialog } from "@/features/captures/add-to-task-dialog";
import { ProcessDialog } from "@/features/captures/process-dialog";
import { useProcessCapture } from "@/features/captures/use-capture-actions";
import { TaskDialog } from "@/features/tasks/task-dialog";
import type { Task } from "@/features/tasks/use-tasks";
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
  // What the open form holds now, edits included. Opening it used up the offer it came from, so
  // this is the only copy until it is sent, saved or offered again.
  const holding = useRef<(() => RefusedWork | null) | null>(null);
  const adding = useRef<(() => { task: Task; description: string } | null) | null>(null);
  const shown = useRef<Reopened | null>(null);
  shown.current = reopened;

  useEffect(() => {
    const setAside = () => {
      const held = shown.current?.open === true ? holding.current?.() : null;
      if (held) {
        offerAgain("That work is still not saved.", held);
      }
    };
    const stop = onReopen((next) => {
      setAside();
      setReopened((current) => ({ work: next, open: true, key: (current?.key ?? 0) + 1 }));
    });
    return () => {
      stop();
      // Signing out takes the form away with no chance to close it.
      setAside();
    };
  }, []);

  useEffect(() => {
    if (work?.kind === "add") {
      const { capture, view } = work;
      holding.current = () => {
        const held = adding.current?.();
        return held ? { kind: "add", capture, view, ...held } : null;
      };
    }
  }, [work]);

  if (reopened === null || work === undefined) {
    return null;
  }
  const { key, open } = reopened;
  // A save that lands late must not close the form that has since taken its place.
  const close = () =>
    setReopened((current) => (current?.key === key ? { ...current, open: false } : current));
  const dismiss = () => {
    const held = holding.current?.();
    if (held) {
      offerAgain("That work is still not saved.", held);
    }
    close();
  };

  if (work.kind === "process") {
    return (
      <ProcessDialog
        key={key}
        capture={open ? work.capture : null}
        view={work.view}
        restored={work.tasks}
        holding={holding}
        onClose={close}
        onDismiss={dismiss}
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
        holding={adding}
        onClose={close}
        onDismiss={dismiss}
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
      holding={holding}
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
