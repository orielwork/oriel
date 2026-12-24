import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type Task, useOpenTasks } from "@/features/tasks/use-tasks";

interface TaskPickerProps {
  onPick: (task: Task) => void;
  onCancel: () => void;
}

export function TaskPicker({ onPick, onCancel }: TaskPickerProps) {
  const [filter, setFilter] = useState("");
  const { tasks, isPending, error } = useOpenTasks(true);

  const needle = filter.trim().toLowerCase();
  const shown =
    needle === "" ? tasks : tasks.filter((task) => task.title.toLowerCase().includes(needle));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="task-filter" className="text-[13px] font-medium">
          Add to a task
        </label>
        <Input
          id="task-filter"
          autoFocus
          value={filter}
          placeholder="Filter by title"
          onChange={(event) => setFilter(event.target.value)}
        />
      </div>

      {error !== null ? (
        <p className="text-[13px] text-destructive">{error.message}</p>
      ) : isPending ? (
        <p className="text-[13px] text-muted-foreground">Loading the tasks.</p>
      ) : shown.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          {tasks.length === 0 ? "There is no open task to add to." : "No task matches that."}
        </p>
      ) : (
        <ul aria-label="Tasks" className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
          {shown.map((task) => (
            <li key={task.id}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => onPick(task)}
              >
                <span className="truncate">{task.title}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Back
        </Button>
      </div>
    </div>
  );
}

interface TaskDescriptionProps {
  task: Task;
  text: string;
  onSave: (description: string) => void;
  onBack: () => void;
}

export function TaskDescription({ task, text, onSave, onBack }: TaskDescriptionProps) {
  const [description, setDescription] = useState(text);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(description);
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="task-description" className="text-[13px] font-medium">
          {task.title}
        </label>
        <Textarea
          id="task-description"
          autoFocus
          rows={6}
          value={description}
          placeholder="What is worth keeping from the capture"
          onChange={(event) => setDescription(event.target.value)}
        />
        {/* The write is a replacement, so the old description has to be visibly at stake. */}
        <p className="text-xs text-muted-foreground">
          {task.description === null
            ? "This task has no description yet."
            : "This replaces the task's description."}
        </p>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" size="sm">
          Add to task
        </Button>
      </div>
    </form>
  );
}
