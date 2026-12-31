import { toast } from "sonner";
import type { components } from "@/api/schema";
import type { Capture, CaptureView } from "@/features/captures/use-captures";
import type { Task } from "@/features/tasks/use-tasks";

type TaskDraft = components["schemas"]["TaskDraft"];

export type RefusedWork =
  | { kind: "process"; capture: Capture; view: CaptureView; tasks: TaskDraft[] }
  | { kind: "add"; capture: Capture; view: CaptureView; task: Task; description: string }
  | { kind: "task"; task: TaskDraft };

let reopen: ((work: RefusedWork) => void) | null = null;

export function onReopen(handler: (work: RefusedWork) => void): () => void {
  reopen = handler;
  return () => {
    if (reopen === handler) {
      reopen = null;
    }
  };
}

// The form that was refused has already closed, and often the screen it stood on has gone too, so
// the toast is the only thing left holding what was typed. It must not time out.
export function offerAgain(message: string, work: RefusedWork): void {
  toast.error(message, {
    duration: Number.POSITIVE_INFINITY,
    closeButton: true,
    action: {
      label: "Open again",
      onClick: (event) => {
        if (reopen === null) {
          // Signed out: letting the click through would dismiss the only copy.
          event.preventDefault();
          toast("Sign in first, then open it again.", { id: "refused-work-sign-in" });
          return;
        }
        reopen(work);
      },
    },
  });
}
