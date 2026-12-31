import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Composer,
  ComposerControls,
  ComposerEditor,
  ComposerFooter,
  ComposerForm,
  ComposerHeader,
} from "@/components/ui/composer";
import { AttachMenu, useMarkdownEditor } from "@/components/ui/markdown-editor";
import type { Task } from "@/features/tasks/use-tasks";
import { TaskPicker } from "./task-picker";
import type { Capture } from "./use-captures";

function AddToTaskForm({
  capture,
  restored,
  onAdd,
}: {
  capture: Capture;
  restored: { task: Task; description: string } | undefined;
  onAdd: (task: Task, description: string) => void;
}) {
  const [initial] = useState(restored?.description ?? capture.text.trim());
  const [chosen, setChosen] = useState<Task | null>(restored?.task ?? null);
  const [description, setDescription] = useState(initial);
  const editor = useMarkdownEditor({
    label: "Description",
    placeholder: "What is worth keeping from the capture",
  });

  // The capture arrives as markdown and the editor only takes blocks, so the text it is seeded
  // with is parsed on opening rather than held as a second copy of the description.
  useEffect(() => {
    if (initial !== "") {
      editor.replaceBlocks(editor.document, editor.tryParseMarkdownToBlocks(initial));
    }
  }, [editor, initial]);

  const ready = chosen !== null && description.trim() !== "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (chosen !== null && ready) {
      onAdd(chosen, description.trim());
    }
  }

  return (
    <ComposerForm onSubmit={submit}>
      <ComposerHeader>
        <TaskPicker value={chosen} onChange={setChosen} />
      </ComposerHeader>
      <ComposerEditor editor={editor} onChange={setDescription} />
      <ComposerFooter>
        <ComposerControls>
          <AttachMenu editor={editor} />
          {/* The write is a replacement, so whatever the task already says has to be visibly at
              stake before the button is pressed. */}
          <p className="min-w-0 truncate pl-1 text-xs text-muted-foreground">
            {chosen === null
              ? "Pick the task this belongs to."
              : chosen.description === null
                ? "This task has no description yet."
                : "This replaces the task's description."}
          </p>
        </ComposerControls>
        <Button type="submit" size="sm" disabled={!ready}>
          Add to task
        </Button>
      </ComposerFooter>
    </ComposerForm>
  );
}

export function AddToTaskDialog({
  capture,
  restored,
  onClose,
  onAdd,
}: {
  capture: Capture | null;
  restored?: { task: Task; description: string };
  onClose: () => void;
  onAdd: (capture: Capture, task: Task, description: string) => void;
}) {
  const shown = useRef<Capture | null>(null);
  if (capture !== null) {
    shown.current = capture;
  }
  const subject = shown.current;

  return (
    <Composer
      open={capture !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      label="Add to task"
      hint="Pick the open task this belongs to, and write what is worth keeping."
      variant="form"
    >
      {subject === null ? null : (
        <AddToTaskForm
          key={subject.id}
          capture={subject}
          restored={restored}
          onAdd={(task, description) => {
            onClose();
            onAdd(subject, task, description);
          }}
        />
      )}
    </Composer>
  );
}
