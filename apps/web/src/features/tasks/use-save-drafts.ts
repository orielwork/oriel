import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { invalidateTasks } from "./invalidate";

export interface ParkedTask {
  title: string;
  description?: string;
  first_step?: string;
  deadline?: string;
  already_done?: boolean;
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
    mutationFn: async ({ tasks }: { tasks: ParkedTask[]; also?: string }) => {
      await Promise.all(
        tasks.map((task) =>
          send(
            api.POST("/v1/tasks", {
              body: {
                id: uuidv7(),
                title: task.title,
                ...(task.description === undefined ? {} : { description: task.description }),
                ...(task.first_step === undefined ? {} : { first_step: task.first_step }),
                ...(task.deadline === undefined ? {} : { deadline: task.deadline }),
                status: task.already_done === true ? "done" : "draft",
              },
            }),
            "The drafts were not saved.",
          ),
        ),
      );
      return tasks;
    },
    onSuccess: (tasks, { also }) => {
      const done = tasks.filter((task) => task.already_done === true).length;
      const said = wording(tasks.length - done, done);
      toast(also === undefined ? said : `${said} ${also}`);
    },
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: () => {
      void invalidateTasks(client);
    },
  });
}
