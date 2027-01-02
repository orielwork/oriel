import { ChevronDown, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { bareFieldClasses, Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type Task, useOpenTasks } from "@/features/tasks/use-tasks";
import { cn } from "@/lib/utils";

export function TaskPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: Task | null;
  onChange: (task: Task) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const { tasks, isPending, error } = useOpenTasks(true);

  const needle = filter.trim().toLowerCase();
  const shown =
    needle === "" ? tasks : tasks.filter((task) => task.title.toLowerCase().includes(needle));

  const pick = (task: Task) => {
    onChange(task);
    setFilter("");
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          aria-label="Add to a task"
          // The task's name stands where every other composer's title stands, so the four forms
          // line up down one edge. The negative margin gives the hover something to fill without
          // moving the text in off that edge.
          className="-ml-2 h-8 min-w-0 flex-1 justify-start gap-2 px-2 text-base font-medium"
        >
          <span className={cn("truncate", value === null && "font-normal text-muted-foreground")}>
            {value?.title ?? "Choose a task"}
          </span>
          <ChevronDown data-icon="inline-end" className="ml-auto text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(22rem,calc(100vw-3rem))] p-0">
        <div className="flex min-w-0 items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <label htmlFor="task-filter" className="sr-only">
            Filter tasks
          </label>
          <Input
            id="task-filter"
            autoFocus
            className={cn(bareFieldClasses, "h-9")}
            value={filter}
            placeholder="Filter tasks"
            onChange={(event) => setFilter(event.target.value)}
            // The popover is portalled out of the composer, but Enter here still reaches its form
            // through React's tree, so the key either picks the one match or does nothing. It must
            // not also reach that form: the composer submits on Ctrl or Cmd Enter, and the submit
            // would carry the task this pick is replacing.
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                const first = shown[0];
                if (first !== undefined) {
                  pick(first);
                }
              }
            }}
          />
        </div>

        <div className="p-1">
          {error !== null ? (
            <p className="px-2 py-2 text-[0.8125rem] text-destructive">{error.message}</p>
          ) : isPending ? (
            <div aria-busy className="flex flex-col gap-1 py-1">
              <span className="sr-only">Loading the tasks</span>
              {[0, 1, 2].map((row) => (
                <span key={row} aria-hidden className="flex h-7 items-center px-2">
                  <span className="h-3 w-full animate-pulse rounded-sm bg-muted" />
                </span>
              ))}
            </div>
          ) : shown.length === 0 ? (
            <p className="px-2 py-2 text-[0.8125rem] text-muted-foreground">
              {tasks.length === 0 ? "There is no open task to add to." : "No task matches that."}
            </p>
          ) : (
            <ul aria-label="Tasks" className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
              {shown.map((task) => (
                <li key={task.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-current={task.id === value?.id ? "true" : undefined}
                    className="w-full justify-start font-normal aria-[current]:bg-muted"
                    onClick={() => pick(task)}
                  >
                    <span className="truncate">{task.title}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
