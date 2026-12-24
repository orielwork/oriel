import { type FormEvent, useRef, useState } from "react";
import type { components } from "@/api/schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Processing } from "./use-capture-actions";
import type { Capture } from "./use-captures";

type TaskDraft = components["schemas"]["TaskDraft"];

interface ProcessFormProps {
  capture: Capture;
  onProcess: (processing: Processing) => void;
  onCancel: () => void;
}

// A collector's title names the thing and the text is all context. Without one the first line
// is the closest thing to a name, so it becomes the title and only the rest is context.
function prefill(capture: Capture): { title: string; description: string } {
  const text = capture.text.trim();
  if (capture.title !== null) {
    return { title: capture.title, description: text };
  }
  const [first = "", ...rest] = text.split("\n");
  return { title: first, description: rest.join("\n").trim() };
}

function ProcessForm({ capture, onProcess, onCancel }: ProcessFormProps) {
  const [{ title: initialTitle, description: initialDescription }] = useState(() =>
    prefill(capture),
  );
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [firstStep, setFirstStep] = useState("");
  const [alreadyDone, setAlreadyDone] = useState(false);
  const [createMore, setCreateMore] = useState(false);
  const [queued, setQueued] = useState<{ key: number; draft: TaskDraft }[]>([]);
  const stepInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);

  const name = title.trim();
  const step = firstStep.trim();
  const body = description.trim();
  // Finished work has no plan to make, so the tick is the one case that needs no step.
  const ready = name !== "" && (alreadyDone || step !== "");
  const pending = queued.length + (ready ? 1 : 0);

  function current(): TaskDraft {
    return {
      title: name,
      ...(body === "" ? {} : { description: body }),
      ...(step === "" ? {} : { first_step: step }),
      ...(alreadyDone ? { already_done: true } : {}),
    };
  }

  function clear() {
    setTitle("");
    setDescription("");
    setFirstStep("");
    setAlreadyDone(false);
    stepInput.current?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready && queued.length === 0) {
      return;
    }

    // One capture is processed once, so every task it became goes in the same request and
    // "create more" collects them rather than sending each on its own.
    if (createMore && ready) {
      nextKey.current += 1;
      setQueued([...queued, { key: nextKey.current, draft: current() }]);
      clear();
      return;
    }

    const held = queued.map((entry) => entry.draft);
    onProcess({ tasks: ready ? [...held, current()] : held });
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <DialogTitle>Process</DialogTitle>
        <DialogDescription className="max-h-28 overflow-y-auto whitespace-pre-wrap">
          {capture.text}
        </DialogDescription>
      </div>

      {queued.length === 0 ? null : (
        <ul aria-label="Tasks to create" className="flex flex-col gap-1 border-t pt-3">
          {queued.map((entry) => (
            <li key={entry.key} className="flex items-center justify-between gap-2 text-[13px]">
              <span className="truncate">{entry.draft.title}</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={`Remove ${entry.draft.title}`}
                onClick={() => setQueued(queued.filter((held) => held.key !== entry.key))}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="process-first-step" className="text-[13px] font-medium">
            First step{alreadyDone ? " (not needed)" : ""}
          </label>
          <Input
            id="process-first-step"
            ref={stepInput}
            autoFocus
            required={!alreadyDone}
            value={firstStep}
            placeholder={alreadyDone ? "Nothing left to do" : "The very next step you can take"}
            onChange={(event) => setFirstStep(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="process-title" className="text-[13px] font-medium">
            Task
          </label>
          <Input
            id="process-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="process-description" className="text-[13px] font-medium">
            Description
          </label>
          <Textarea
            id="process-description"
            rows={3}
            value={description}
            placeholder="Context worth keeping"
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={alreadyDone}
            onChange={(event) => setAlreadyDone(event.target.checked)}
          />
          Already done
        </label>

        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={createMore}
            onChange={(event) => setCreateMore(event.target.checked)}
          />
          Create more
        </label>

        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={pending === 0}>
            {createMore && ready
              ? "Save and add another"
              : alreadyDone && pending === 1
                ? "Record it"
                : pending > 1
                  ? `Create ${pending} tasks`
                  : "Create task"}
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-2 border-t pt-3">
        <p className="text-xs text-muted-foreground">Nothing to do?</p>
        <Button variant="outline" size="sm" onClick={() => onProcess({ tasks: [] })}>
          Not relevant
        </Button>
      </div>
    </>
  );
}

interface ProcessDialogProps {
  capture: Capture | null;
  onProcess: (capture: Capture, processing: Processing) => void;
  onClose: () => void;
}

export function ProcessDialog({ capture, onProcess, onClose }: ProcessDialogProps) {
  const shown = useRef<Capture | null>(null);
  if (capture !== null) {
    shown.current = capture;
  }
  const subject = shown.current;

  return (
    <Dialog
      open={capture !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      {subject === null ? null : (
        <DialogContent key={subject.id} className="max-w-xl">
          <ProcessForm
            capture={subject}
            onCancel={onClose}
            onProcess={(processing) => {
              onClose();
              onProcess(subject, processing);
            }}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}
