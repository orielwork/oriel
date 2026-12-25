import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { invalidateTasks } from "./invalidate";

export function TaskDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [title, setTitle] = useState("");
  const [firstStep, setFirstStep] = useState("");
  const client = useQueryClient();

  const create = useMutation({
    mutationFn: (task: { title: string; first_step: string }) =>
      send(
        api.POST("/v1/tasks", { body: { ...task, status: "open" } }),
        "The task was not created.",
      ),
    onSuccess: () => {
      setTitle("");
      setFirstStep("");
      onOpenChange(false);
      toast("Task created, in the backlog.");
    },
    onError: (reason: Error) => toast.error(reason.message),
    onSettled: async () => {
      await invalidateTasks(client);
    },
  });

  const ready = title.trim() !== "" && firstStep.trim() !== "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready && !create.isPending) {
      create.mutate({ title: title.trim(), first_step: firstStep.trim() });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <div className="flex flex-col gap-1">
          <DialogTitle>New task</DialogTitle>
          {/* The composer asks for the two things a task cannot open without, and the Tasks
              screen owns the rest: a day, a deadline and a cue are decisions for planning. */}
          <DialogDescription>
            A task needs a first step. The day, the deadline and the cue are decided on the Tasks
            screen.
          </DialogDescription>
        </div>
        <form className="flex flex-col gap-3" onSubmit={submit}>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="task-title" className="text-xs text-muted-foreground">
              Title
            </label>
            <Input
              id="task-title"
              autoFocus
              placeholder="What is it?"
              disabled={create.isPending}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="task-step" className="text-xs text-muted-foreground">
              First step
            </label>
            <Input
              id="task-step"
              placeholder="The next thing you can do"
              disabled={create.isPending}
              value={firstStep}
              onChange={(event) => setFirstStep(event.target.value)}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              aria-busy={create.isPending}
              disabled={create.isPending || !ready}
            >
              Create task
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
