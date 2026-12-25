import { Check, CircleSlash, Ellipsis, Flame, Play, Undo2 } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { tasksHref } from "./task-detail";
import type { Task, TaskView } from "./use-tasks";

interface TaskRowProps {
  task: Task;
  view: TaskView;
  selected: boolean;
  canStart: boolean;
  onStart: (task: Task) => void;
  onComplete: (task: Task) => void;
  onDrop: (task: Task) => void;
  onReopen: (task: Task) => void;
  onPromote: (task: Task) => void;
  onRestore: (task: Task) => void;
  onDeleteForever: (task: Task) => void;
}

const statusLabels: Record<string, string> = {
  done: "Done",
  dropped: "Dropped",
  draft: "Unfinished",
};

export function TaskRow({
  task,
  view,
  selected,
  canStart,
  onStart,
  onComplete,
  onDrop,
  onReopen,
  onPromote,
  onRestore,
  onDeleteForever,
}: TaskRowProps) {
  // A deleted task keeps the status it was deleted with, so the trash decides what the row
  // offers rather than the status doing it.
  const inTrash = task.deleted_at !== null;
  const open = task.status === "open" && !inTrash;
  const label = statusLabels[task.status];
  const [params] = useSearchParams();
  const q = params.get("q")?.trim() || undefined;

  return (
    <li className="group/row flex items-start gap-1">
      <Link
        to={tasksHref(view, task.id, q)}
        aria-current={selected ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg px-2 py-1.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50",
          selected && "bg-muted",
        )}
      >
        <span
          className={cn("line-clamp-2 text-[13px] break-words", !open && "text-muted-foreground")}
        >
          {task.title}
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {/* The next action is the first incomplete step, which is what a session opens on. */}
          {task.next_action === null ? null : (
            <span className="truncate text-foreground/70">{task.next_action}</span>
          )}
          {label === undefined ? null : (
            <>
              {task.next_action === null ? null : <span aria-hidden>·</span>}
              <span>{label}</span>
            </>
          )}
          {task.deadline === null ? null : (
            <>
              <span aria-hidden>·</span>
              {/* Shown as information, never as urgency: nothing is marked overdue. */}
              <span>Due {task.deadline}</span>
            </>
          )}
        </span>
      </Link>

      <div className="flex shrink-0 items-center gap-0.5 py-1.5">
        {task.status === "draft" && !inTrash ? (
          <Button variant="outline" size="xs" onClick={() => onPromote(task)}>
            Promote
          </Button>
        ) : null}
        {open ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Start a session on ${task.title}`}
                // One session runs at a time, so the row refuses rather than letting the server
                // answer a request the client could already see was going to fail.
                disabled={!canStart}
                onClick={() => onStart(task)}
              >
                <Play className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Start a session</TooltipContent>
          </Tooltip>
        ) : null}
        {open ? (
          <Button variant="outline" size="xs" onClick={() => onComplete(task)}>
            <Check />
            Done
          </Button>
        ) : null}

        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Task actions"
                  className="transition-opacity md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 md:aria-expanded:opacity-100"
                >
                  <Ellipsis className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Task actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            {inTrash ? (
              <>
                <DropdownMenuItem onSelect={() => onRestore(task)}>
                  <Undo2 />
                  Restore
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => onDeleteForever(task)}>
                  <Flame />
                  Delete permanently
                </DropdownMenuItem>
              </>
            ) : (
              <>
                {open ? (
                  <DropdownMenuItem onSelect={() => onDrop(task)}>
                    <CircleSlash />
                    Drop
                  </DropdownMenuItem>
                ) : null}
                {view === "done" ? (
                  <DropdownMenuItem onSelect={() => onReopen(task)}>
                    <Undo2 />
                    Reopen
                  </DropdownMenuItem>
                ) : null}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
