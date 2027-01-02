import { Bell, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { bareFieldClasses, Input } from "@/components/ui/input";
import { useSyncedDraft } from "@/hooks/use-synced-draft";
import { cn } from "@/lib/utils";
import type { Task } from "./use-tasks";

// An occasion that comes before the chance to act, which is the whole point of the cue: a time of
// day is a reminder and this is not one.
const examples = ["after lunch", "when I open my laptop", "before I leave the house"];

// `Start` rather than `When`, because what follows is the user's own phrase and half the useful
// ones already begin with a conjunction: `When when I open my laptop` is what the old prefix read
// as. `Start` takes all of them, and it names the thing a cue is actually for.
export const CUE_PREFIX = "Start";

export function CueField({
  task,
  onSave,
  showExamples = false,
  confirmable = false,
  className,
}: {
  task: Task;
  onSave: (trigger: string | null) => void;
  showExamples?: boolean;
  // A dialog needs a way out that is not the Enter key, where a field saved on the way out of it
  // does not.
  confirmable?: boolean;
  className?: string;
}) {
  const trigger = task.trigger ?? "";
  const [cue, setCue] = useSyncedDraft(trigger);

  function save() {
    const next = cue.trim();
    if (next === trigger) {
      return;
    }
    onSave(next === "" ? null : next);
  }

  return (
    <form
      className={cn("flex flex-col gap-2", className)}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="flex h-8 items-center gap-2 rounded-lg border bg-muted/40 pr-1 pl-2.5">
        <Bell className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="shrink-0 text-xs text-muted-foreground">{CUE_PREFIX}</span>
        {/* The prefix is not part of what you are typing, so a rule says where yours begins. */}
        <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
        <Input
          aria-label={`Cue for ${task.title}`}
          value={cue}
          placeholder="after lunch"
          className={cn(bareFieldClasses, "min-w-0 flex-1 text-[0.8125rem] md:text-[0.8125rem]")}
          onChange={(event) => setCue(event.target.value)}
          onBlur={confirmable ? undefined : save}
        />
        {confirmable ? (
          <Button
            type="submit"
            variant="ghost"
            size="icon-xs"
            aria-label="Save the cue"
            className="size-6 shrink-0"
          >
            <Check className="size-4 text-muted-foreground" />
          </Button>
        ) : null}
      </div>
      {showExamples ? (
        <div className="flex flex-wrap gap-1">
          {examples.map((example) => (
            <Button
              key={example}
              type="button"
              variant="outline"
              size="xs"
              className="text-muted-foreground"
              onClick={() => setCue(example)}
            >
              {example}
            </Button>
          ))}
        </div>
      ) : null}
    </form>
  );
}
