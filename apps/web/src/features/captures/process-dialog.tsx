import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Processing } from "./use-capture-actions";
import type { Capture } from "./use-captures";

interface ProcessFormProps {
  capture: Capture;
  onProcess: (processing: Processing) => void;
  onCancel: () => void;
}

function ProcessForm({ capture, onProcess, onCancel }: ProcessFormProps) {
  const [title, setTitle] = useState(
    () => capture.title ?? capture.text.trim().split("\n")[0] ?? "",
  );
  const [firstStep, setFirstStep] = useState("");
  const [alreadyDone, setAlreadyDone] = useState(false);

  const name = title.trim();
  const step = firstStep.trim();
  // Finished work has no plan to make, so the tick is the one case that needs no step.
  const incomplete = name === "" || (!alreadyDone && step === "");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (incomplete) {
      return;
    }

    onProcess({
      tasks: [
        {
          title: name,
          ...(step === "" ? {} : { first_step: step }),
          ...(alreadyDone ? { already_done: true } : {}),
        },
      ],
    });
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <DialogTitle>Process</DialogTitle>
        <DialogDescription className="max-h-28 overflow-y-auto whitespace-pre-wrap">
          {capture.text}
        </DialogDescription>
      </div>

      <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="process-first-step" className="text-[13px] font-medium">
            First step{alreadyDone ? " (not needed)" : ""}
          </label>
          <Input
            id="process-first-step"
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

        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={alreadyDone}
            onChange={(event) => setAlreadyDone(event.target.checked)}
          />
          Already done
        </label>

        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={incomplete}>
            {alreadyDone ? "Record it" : "Create task"}
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-2 border-t pt-3">
        <p className="text-xs text-muted-foreground">Nothing to do?</p>
        <Button variant="outline" size="sm" onClick={() => onProcess({ tasks: [] })}>
          Dismiss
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
