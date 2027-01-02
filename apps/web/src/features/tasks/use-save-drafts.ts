import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import type { components } from "@/api/schema";
import type { Capture, CaptureView } from "@/features/captures/use-captures";
import { offerAgain } from "@/features/recovery/refused-work";
import { invalidateTasks } from "./invalidate";
import { saveTask } from "./save-task";

/** The id is the one an earlier attempt was sent under, which that attempt may have landed on. */
export type ParkedTask = components["schemas"]["TaskDraft"] & { id?: string };

interface Parking {
  tasks: ParkedTask[];
  from?: { capture: Capture; view: CaptureView };
}

function wording(drafts: number, done: number): string {
  const saved = drafts === 1 ? "Saved as a draft." : `${drafts} saved as drafts.`;
  if (done === 0) {
    return saved;
  }
  const recorded = done === 1 ? "1 recorded as done." : `${done} recorded as done.`;
  return drafts === 0 ? recorded : `${saved} ${recorded}`;
}

// Work left in a composer is parked rather than lost: a draft needs no step and sits out of every
// working view, which is what makes it safe to write without being asked. Finished work is the one
// exception, because a draft cannot be done and the route takes `done` on create for exactly this.
export function useSaveDrafts() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async ({ tasks: given }: Parking) => {
      const tasks = given.map((task) => ({ ...task, id: task.id ?? uuidv7() }));
      const results = await Promise.allSettled(
        tasks.map((task) =>
          saveTask(
            {
              id: task.id,
              title: task.title,
              ...(task.description == null ? {} : { description: task.description }),
              ...(task.first_step === undefined ? {} : { first_step: task.first_step }),
              ...(task.deadline == null ? {} : { deadline: task.deadline }),
              status: task.already_done === true ? "done" : "draft",
            },
            "The drafts were not saved.",
          ),
        ),
      );
      return {
        saved: tasks.filter((_task, index) => results[index]?.status === "fulfilled"),
        refused: tasks.filter((_task, index) => results[index]?.status === "rejected"),
        reason: results.find((result) => result.status === "rejected")?.reason as Error | undefined,
      };
    },
    onSuccess: ({ saved, refused, reason }, { tasks, from }) => {
      if (saved.length > 0) {
        const done = saved.filter((task) => task.already_done === true).length;
        const said = wording(saved.length - done, done);
        toast(from === undefined ? said : `${said} The capture is still in your inbox.`);
      }
      const [first] = refused;
      if (first === undefined || reason === undefined) {
        return;
      }
      offerAgain(
        saved.length === 0
          ? reason.message
          : `${refused.length} of ${tasks.length} tasks were not saved.`,
        from === undefined
          ? { kind: "task", task: first }
          : { kind: "process", ...from, tasks: refused },
      );
    },
    onSettled: () => {
      void invalidateTasks(client);
    },
  });
}
