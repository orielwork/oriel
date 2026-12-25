import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import { api } from "@/api/client";
import { send } from "@/api/send";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { invalidateTasks } from "./invalidate";

interface Submission {
  id: string;
  title: string;
  first_step: string;
  session: number;
}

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
  // The API accepts a client-supplied id on create and returns the existing task when it is
  // reused, so a lost reply cannot turn a retry into a second task. Both change with each opening,
  // and the session tells a late success from the composer that has since been reopened.
  const session = useRef(0);
  const id = useRef(uuidv7());

  useEffect(() => {
    if (open) {
      session.current += 1;
      id.current = uuidv7();
    }
  }, [open]);

  const create = useMutation({
    mutationFn: (task: Submission) =>
      send(
        api.POST("/v1/tasks", {
          body: {
            id: task.id,
            title: task.title,
            first_step: task.first_step,
            status: "open",
          },
        }),
        "The task was not created.",
      ),
    onSuccess: (_data, submitted) => {
      if (session.current === submitted.session) {
        setTitle("");
        setFirstStep("");
        onOpenChange(false);
      }
      toast("Task created, in the backlog.");
    },
    onError: (reason: Error) => toast.error(reason.message),
    // The refetch is background work, not part of the write: awaiting it kept the composer's
    // inputs disabled while the list was still catching up.
    onSettled: () => {
      void invalidateTasks(client);
    },
  });

  const ready = title.trim() !== "" && firstStep.trim() !== "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready && !create.isPending) {
      create.mutate({
        id: id.current,
        title: title.trim(),
        first_step: firstStep.trim(),
        session: session.current,
      });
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
