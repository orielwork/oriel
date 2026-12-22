import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Processing } from "./use-item-actions";
import type { Item } from "./use-items";

interface ProcessFormProps {
  item: Item;
  onProcess: (processing: Processing) => void;
  onCancel: () => void;
}

function ProcessForm({ item, onProcess, onCancel }: ProcessFormProps) {
  const [title, setTitle] = useState(() => item.text.trim().split("\n")[0] ?? "");
  const [nextAction, setNextAction] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = title.trim();
    if (name === "") {
      return;
    }

    const step = nextAction.trim();
    onProcess({
      outcome: "task",
      tasks: [{ title: name, ...(step === "" ? {} : { next_action: step }) }],
    });
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <DialogTitle>Process</DialogTitle>
        <DialogDescription className="max-h-28 overflow-y-auto whitespace-pre-wrap">
          {item.text}
        </DialogDescription>
      </div>

      <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="process-next-action" className="text-[13px] font-medium">
            Next action
          </label>
          <Input
            id="process-next-action"
            autoFocus
            value={nextAction}
            placeholder="The very next step you can take"
            onChange={(event) => setNextAction(event.target.value)}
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

        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={title.trim() === ""}>
            Create task
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-2 border-t pt-3">
        <p className="text-xs text-muted-foreground">Not a task?</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => onProcess({ outcome: "reference" })}>
            Keep as a reference
          </Button>
          <Button variant="outline" size="sm" onClick={() => onProcess({ outcome: "done_now" })}>
            Done already
          </Button>
          <Button variant="outline" size="sm" onClick={() => onProcess({ outcome: "discarded" })}>
            Discard
          </Button>
        </div>
      </div>
    </>
  );
}

interface ProcessDialogProps {
  item: Item | null;
  onProcess: (item: Item, processing: Processing) => void;
  onClose: () => void;
}

export function ProcessDialog({ item, onProcess, onClose }: ProcessDialogProps) {
  const shown = useRef<Item | null>(null);
  if (item !== null) {
    shown.current = item;
  }
  const subject = shown.current;

  return (
    <Dialog
      open={item !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      {subject === null ? null : (
        <DialogContent key={subject.id} className="max-w-xl">
          <ProcessForm
            item={subject}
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
