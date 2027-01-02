import { CircleCheck, CornerDownRight, X } from "lucide-react";
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { RefusedWork } from "@/features/recovery/refused-work";
import { type ParkedTask, useSaveDrafts } from "@/features/tasks/use-save-drafts";
import { useWorkspace } from "@/features/workspace/use-workspace";

import type { Capture, CaptureView } from "./use-captures";

// What the form would park, and how much of it the user had already set aside behind "create
// more". The second decides whether closing rescues anything at all.
interface Holding {
  tasks: ParkedTask[];
  collected: number;
  /** Everything typed, including a task with no name yet, which cannot be parked. */
  typed: ParkedTask[];
}

// The processing route caps one capture's tasks, and the whole batch is refused past it.
const MAX_TASKS = 200;

// A collector's title names the thing, and where there is none the form asks rather than guesses.
// The text is the context either way, and it is carried over whole: splitting a first line off it
// produced a name out of a sentence fragment and tore the body in half to do it.
function prefill(capture: Capture): { title: string; description: string } {
  return { title: capture.title?.trim() ?? "", description: capture.text.trim() };
}

function ProcessForm({
  capture,
  restored,
  onProcess,
  onAbandon,
  onPark,
}: {
  capture: Capture;
  restored: ParkedTask[] | undefined;
  onProcess: (tasks: ParkedTask[]) => void;
  onAbandon: RefObject<(() => Holding) | null>;
  onPark: () => void;
}) {
  // The last task a refused save held was the one in the fields, so that is where it goes back.
  const [{ last, title: initialTitle, description: initialDescription }] = useState(() => {
    const last = restored?.at(-1);
    return last === undefined
      ? { last, ...prefill(capture) }
      : { last, title: last.title, description: last.description ?? "" };
  });
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [firstStep, setFirstStep] = useState(last?.first_step ?? "");
  const [deadline, setDeadline] = useState<string | null>(last?.deadline ?? null);
  const [alreadyDone, setAlreadyDone] = useState(last?.already_done ?? false);
  const [id, setId] = useState(last?.id);
  const [createMore, setCreateMore] = useState(false);
  const [queued, setQueued] = useState<{ key: number; draft: ParkedTask }[]>(() =>
    (restored ?? []).slice(0, -1).map((draft, index) => ({ key: index, draft })),
  );
  const stepInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(queued.length);
  const today = useWorkspace().data?.current_day;
  const editor = useMarkdownEditor({
    label: "Description",
    placeholder: "Context worth keeping, or type '/' for commands",
  });

  // The capture arrives as markdown and the editor only takes blocks, so the text it is seeded
  // with is parsed on opening rather than held as a second copy of the description.
  useEffect(() => {
    if (initialDescription !== "") {
      editor.replaceBlocks(editor.document, editor.tryParseMarkdownToBlocks(initialDescription));
    }
  }, [editor, initialDescription]);

  const name = title.trim();
  const step = firstStep.trim();
  const body = description.trim();
  // Finished work has no plan to make, so the tick is the one case that needs no step.
  const ready = name !== "" && (alreadyDone || step !== "");
  const started = name !== "" || step !== "" || body !== "";
  const full = queued.length >= MAX_TASKS;
  const pending = queued.length + (ready && !full ? 1 : 0);
  // Submitting past a half-written task would drop it without saying so.
  const blocked = pending === 0 || (started && (!ready || full));

  function current(): ParkedTask {
    return {
      ...(id === undefined ? {} : { id }),
      title: name,
      ...(body === "" ? {} : { description: body }),
      ...(step === "" ? {} : { first_step: step }),
      ...(deadline === null ? {} : { deadline }),
      ...(alreadyDone ? { already_done: true } : {}),
    };
  }

  // Finished work has no plan to make, so the tick takes the step away rather than leaving one
  // in a field it has just disabled.
  function markDone(done: boolean) {
    setAlreadyDone(done);
    if (done) {
      setFirstStep("");
    }
  }

  // Everything the form is holding: the tasks already set aside, and the one being written if it
  // has a name. A task cannot be parked without one, so this is also what decides whether the
  // button is offered.
  function parked(): ParkedTask[] {
    return [...queued.map((entry) => entry.draft), ...(name === "" ? [] : [current()])];
  }

  // The form reports what it is holding and the dialog does the writing: this component unmounts
  // the moment the dialog closes, and react-query drops an unmounted observer's callbacks, so a
  // save started from here would go through with nothing to say it had.
  useEffect(() => {
    onAbandon.current = () => ({
      tasks: parked(),
      collected: queued.length,
      typed: [
        ...queued.map((entry) => entry.draft),
        ...(started || deadline !== null ? [current()] : []),
      ],
    });
  });

  function clear() {
    setTitle("");
    setDescription("");
    setFirstStep("");
    setDeadline(null);
    setAlreadyDone(false);
    setId(undefined);
    editor.replaceBlocks(editor.document, [{ type: "paragraph" }]);
    stepInput.current?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked) {
      return;
    }

    // One capture is processed once, so every task it became goes in the same request and
    // "create more" collects them rather than sending each on its own.
    if (createMore && ready && !full) {
      nextKey.current += 1;
      setQueued([...queued, { key: nextKey.current, draft: current() }]);
      clear();
      return;
    }

    const held = queued.map((entry) => entry.draft);
    onProcess(ready && !full ? [...held, current()] : held);
  }

  return (
    <ComposerForm onSubmit={handleSubmit}>
      <ComposerHeader
        actions={
          parked().length === 0 ? null : (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              onClick={onPark}
            >
              Save as draft
            </Button>
          )
        }
      >
        <ComposerTitle
          id="process-title"
          label="Task"
          autoFocus={initialTitle === ""}
          placeholder="What is it?"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </ComposerHeader>

      {queued.length === 0 ? null : (
        <ul
          aria-label="Tasks to create"
          className="flex max-h-16 shrink-0 flex-wrap gap-1 overflow-y-auto"
        >
          {queued.map((entry) => (
            <li key={entry.key}>
              <span className="inline-flex max-w-56 items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-xs">
                <span className="truncate">{entry.draft.title}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove ${entry.draft.title}`}
                  onClick={() => setQueued(queued.filter((held) => held.key !== entry.key))}
                >
                  <X className="text-muted-foreground" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <ComposerEditor editor={editor} onChange={setDescription} />

      <ComposerField
        id="process-first-step"
        label="First step"
        ref={stepInput}
        autoFocus={initialTitle !== ""}
        icon={<CornerDownRight className="size-4 text-muted-foreground" />}
        placeholder={alreadyDone ? "Nothing left to do" : "The very next step you can take"}
        disabled={alreadyDone}
        value={firstStep}
        onChange={(event) => setFirstStep(event.target.value)}
      />

      <ComposerFooter>
        <ComposerControls>
          <AttachMenu editor={editor} />
          <DateToken label="Deadline" value={deadline} onChange={setDeadline} today={today} />
          {/* A toggle, not a token: it keeps its size and takes a fill when it is on, where the
              deadline grows because it has a date to show and this has nothing to say. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant={alreadyDone ? "secondary" : "ghost"}
                size="icon-sm"
                aria-pressed={alreadyDone}
                aria-label="Already done"
                onClick={() => markDone(!alreadyDone)}
              >
                <CircleCheck
                  className={alreadyDone ? "text-foreground" : "text-muted-foreground"}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Already done</TooltipContent>
          </Tooltip>
        </ComposerControls>
        <div className="flex items-center gap-3">
          <label
            htmlFor="process-create-more"
            className="flex items-center gap-2 text-xs text-muted-foreground"
          >
            <Switch id="process-create-more" checked={createMore} onCheckedChange={setCreateMore} />
            Create more
          </label>
          <Button type="submit" size="sm" disabled={blocked}>
            {createMore && ready
              ? "Save and add another"
              : alreadyDone && pending === 1
                ? "Record it"
                : pending > 1
                  ? `Create ${pending} tasks`
                  : "Create task"}
          </Button>
        </div>
      </ComposerFooter>
    </ComposerForm>
  );
}

export function ProcessDialog({
  capture,
  view,
  restored,
  onProcess,
  onClose,
  onDismiss = onClose,
  holding,
}: {
  capture: Capture | null;
  view: CaptureView;
  restored?: ParkedTask[];
  onProcess: (capture: Capture, processing: { tasks: ParkedTask[] }) => void;
  onClose: () => void;
  /** Closed with nothing sent or saved, where that is not the same as being finished with. */
  onDismiss?: () => void;
  holding?: RefObject<(() => RefusedWork | null) | null>;
}) {
  const shown = useRef<Capture | null>(null);
  if (capture !== null) {
    shown.current = capture;
  }
  const subject = shown.current;
  const drafts = useSaveDrafts();
  const abandon = useRef<(() => Holding) | null>(null);
  useEffect(() => {
    if (holding !== undefined) {
      holding.current = () => {
        const tasks = abandon.current?.().typed ?? [];
        return subject === null || tasks.length === 0
          ? null
          : { kind: "process", capture: subject, view, tasks };
      };
    }
  });
  const save = (held: Holding) => {
    if (held.tasks.length > 0 && subject !== null) {
      drafts.mutate({ tasks: held.tasks, from: { capture: subject, view } });
    }
    onClose();
  };
  const park = () => save(abandon.current?.() ?? { tasks: [], collected: 0, typed: [] });
  // Closing rescues only what "create more" has already banked. One task half-written is the
  // same as closing any other form, but a task you pressed Save and add another on reads as put
  // away, and it only ever lived in memory until the one process request went.
  const close = () => {
    const held = abandon.current?.();
    if (held !== undefined && held.collected > 0) {
      save(held);
    } else {
      onDismiss();
    }
  };

  return (
    <Composer
      open={capture !== null}
      onOpenChange={(open) => {
        if (!open) {
          close();
        }
      }}
      label="Create task"
      hint="Name the work and write the very next step. The day and the cue come later."
      variant="form"
    >
      {subject === null ? null : (
        <ProcessForm
          key={subject.id}
          capture={subject}
          restored={restored}
          onAbandon={abandon}
          onPark={park}
          onProcess={(tasks) => {
            onClose();
            onProcess(subject, { tasks });
          }}
        />
      )}
    </Composer>
  );
}
