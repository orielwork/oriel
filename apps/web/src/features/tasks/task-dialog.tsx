import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CornerDownRight } from "lucide-react";
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { v7 as uuidv7 } from "uuid";
import { Button } from "@/components/ui/button";
import {
  Composer,
  ComposerControls,
  ComposerEditor,
  ComposerField,
  ComposerFooter,
  ComposerForm,
  ComposerHeader,
  ComposerTitle,
} from "@/components/ui/composer";
import { DateToken } from "@/components/ui/date-token";
import { AttachMenu, useMarkdownEditor } from "@/components/ui/markdown-editor";
import { Switch } from "@/components/ui/switch";
import type { RefusedWork } from "@/features/recovery/refused-work";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { invalidateTasks } from "./invalidate";
import { saveTask } from "./save-task";
import { type ParkedTask, useSaveDrafts } from "./use-save-drafts";

interface Submission {
  id: string;
  title: string;
  first_step: string;
  description?: string;
  deadline?: string;
  session: number;
}

export function TaskDialog({
  open,
  restored,
  onOpenChange,
  onSetAside,
  holding,
}: {
  open: boolean;
  restored?: ParkedTask;
  onOpenChange: (open: boolean) => void;
  onSetAside?: (task: ParkedTask, reason?: string) => void;
  holding?: RefObject<(() => RefusedWork | null) | null>;
}) {
  const [initialDescription] = useState(restored?.description ?? "");
  const [title, setTitle] = useState(restored?.title ?? "");
  const [description, setDescription] = useState(initialDescription);
  const [firstStep, setFirstStep] = useState(restored?.first_step ?? "");
  const [deadline, setDeadline] = useState<string | null>(restored?.deadline ?? null);
  const [createMore, setCreateMore] = useState(false);
  const client = useQueryClient();
  const drafts = useSaveDrafts();
  const editor = useMarkdownEditor({
    label: "Description",
    placeholder: "Context worth keeping, or type '/' for commands",
  });
  const titleInput = useRef<HTMLInputElement>(null);
  const today = useWorkspace().data?.current_day;
  // The API accepts a client-supplied id on create and returns the existing task when it is
  // reused, so a lost reply cannot turn a retry into a second task. A form brought back keeps the
  // id it was refused under. A new one is minted only once a create has landed, and the session tells a late success from a composer since reopened.
  const session = useRef(0);
  const restoredId = restored?.id;
  const id = useRef(restoredId ?? uuidv7());

  useEffect(() => {
    if (open) {
      session.current += 1;
      id.current = restoredId ?? uuidv7();
    }
  }, [open, restoredId]);

  useEffect(() => {
    if (initialDescription !== "") {
      editor.replaceBlocks(editor.document, editor.tryParseMarkdownToBlocks(initialDescription));
    }
  }, [editor, initialDescription]);

  function reset() {
    id.current = uuidv7();
    setTitle("");
    setDescription("");
    setFirstStep("");
    setDeadline(null);
    editor.replaceBlocks(editor.document, [{ type: "paragraph" }]);
  }

  const create = useMutation({
    mutationFn: (task: Submission) =>
      saveTask(
        {
          id: task.id,
          title: task.title,
          first_step: task.first_step,
          ...(task.description === undefined ? {} : { description: task.description }),
          ...(task.deadline === undefined ? {} : { deadline: task.deadline }),
          status: "open",
        },
        "The task was not created.",
      ),
    onSuccess: (_data, submitted) => {
      if (session.current === submitted.session) {
        reset();
        if (createMore) {
          titleInput.current?.focus();
        } else {
          onOpenChange(false);
        }
      }
      toast("Task created, in the backlog.");
    },
    onError: (reason: Error) => {
      if (!open && onSetAside !== undefined) {
        onSetAside(written(), reason.message);
      } else {
        toast.error(reason.message);
      }
    },
    // The refetch is background work, not part of the write: awaiting it kept the composer's
    // inputs disabled while the list was still catching up.
    onSettled: () => {
      void invalidateTasks(client);
    },
  });

  const name = title.trim();
  const step = firstStep.trim();
  const body = description.trim();
  const ready = name !== "" && step !== "";

  function written(): ParkedTask {
    return {
      id: id.current,
      title: name,
      ...(body === "" ? {} : { description: body }),
      ...(step === "" ? {} : { first_step: step }),
      ...(deadline === null ? {} : { deadline }),
    };
  }

  const started = name !== "" || body !== "" || step !== "" || deadline !== null;

  useEffect(() => {
    if (holding !== undefined) {
      holding.current = () => (started ? { kind: "task", task: written() } : null);
    }
  });

  function dismiss(next: boolean) {
    if (!next && started && !create.isPending) {
      onSetAside?.(written());
    }
    onOpenChange(next);
  }

  // A task cannot be parked without a name, so what can be saved is exactly what has one. That is
  // also what decides whether the button is there at all: it never shows an action that refuses.
  function parked(): ParkedTask[] {
    return name === "" ? [] : [written()];
  }

  // Only the button parks. Closing leaves the form as it was, which is what lets you shut the
  // composer to look something up and come back to what you were writing.
  function park() {
    const tasks = parked();
    if (tasks.length > 0 && !create.isPending) {
      drafts.mutate({ tasks });
      // The composer outlives its own closing, so what it parked has to leave the form with it:
      // reopening would otherwise offer the draft back and file a second copy on the next close.
      reset();
    }
    onOpenChange(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready && !create.isPending) {
      create.mutate({
        id: id.current,
        title: name,
        first_step: step,
        ...(body === "" ? {} : { description: body }),
        ...(deadline === null ? {} : { deadline }),
        session: session.current,
      });
    }
  }

  return (
    <Composer
      open={open}
      onOpenChange={dismiss}
      label="New task"
      hint="A task needs a first step. The day and the cue are decided on the Tasks screen."
      busy={create.isPending}
      variant="form"
    >
      <ComposerForm onSubmit={submit}>
        <ComposerHeader
          actions={
            parked().length === 0 ? null : (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="text-muted-foreground"
                disabled={create.isPending}
                onClick={park}
              >
                Save as draft
              </Button>
            )
          }
        >
          <ComposerTitle
            id="task-title"
            label="Title"
            ref={titleInput}
            autoFocus
            placeholder="What is it?"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </ComposerHeader>
        <ComposerEditor editor={editor} onChange={setDescription} />
        <ComposerField
          id="task-step"
          label="First step"
          icon={<CornerDownRight className="size-4 text-muted-foreground" />}
          placeholder="The next thing you can do"
          value={firstStep}
          onChange={(event) => setFirstStep(event.target.value)}
        />
        <ComposerFooter>
          <ComposerControls>
            <AttachMenu editor={editor} disabled={create.isPending} />
            <DateToken
              label="Deadline"
              value={deadline}
              onChange={setDeadline}
              today={today}
              disabled={create.isPending}
            />
          </ComposerControls>
          <div className="flex items-center gap-3">
            <label
              htmlFor="task-create-more"
              className="flex items-center gap-2 text-xs text-muted-foreground"
            >
              <Switch
                id="task-create-more"
                checked={createMore}
                onCheckedChange={setCreateMore}
                disabled={create.isPending}
              />
              Create more
            </label>
            <Button
              type="submit"
              size="sm"
              aria-busy={create.isPending}
              disabled={create.isPending || !ready}
            >
              Create task
            </Button>
          </div>
        </ComposerFooter>
      </ComposerForm>
    </Composer>
  );
}
