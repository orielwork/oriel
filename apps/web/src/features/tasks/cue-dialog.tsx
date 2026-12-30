import { Dialog as DialogPrimitive } from "radix-ui";
import { useRef } from "react";
import {
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { CueField } from "./cue-field";
import type { Task } from "./use-tasks";

// The cue used to be written only while planning a whole day. It belongs to one task, so it is
// asked for one task at a time, from the row's own menu, the same way its day is.
export function CueDialog({
  task,
  onClose,
  onSave,
}: {
  task: Task | null;
  onClose: () => void;
  onSave: (task: Task, trigger: string | null) => void;
}) {
  const openedFrom = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  const open = task !== null;
  if (open && !wasOpen.current) {
    openedFrom.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  wasOpen.current = open;

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogContent
        className="max-w-md gap-4"
        onCloseAutoFocus={(event) => {
          const opener = openedFrom.current;
          if (opener?.isConnected === true) {
            event.preventDefault();
            opener.focus();
          }
        }}
      >
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle>When will you do this?</DialogTitle>
            {/* The task is named here, which is why the sentence in the field below stops at the
                field rather than repeating it. */}
            <DialogDescription className="line-clamp-2 break-words text-foreground">
              {task?.title}
            </DialogDescription>
          </div>
          <DialogCloseButton />
        </div>
        {task === null ? null : (
          <div className="flex flex-col gap-3">
            <CueField
              task={task}
              showExamples
              confirmable
              onSave={(trigger) => {
                onSave(task, trigger);
                onClose();
              }}
            />
            <p className="text-xs text-muted-foreground">
              Name an occasion that comes before the chance to do it. A moment you will notice works
              where a time of day does not.
            </p>
          </div>
        )}
      </DialogContent>
    </DialogPrimitive.Root>
  );
}
