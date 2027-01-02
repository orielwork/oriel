import {
  Bell,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  Circle,
  CircleCheck,
  CircleFadingArrowUp,
  CircleSlash,
  Ellipsis,
  Flame,
  Hourglass,
  Play,
  SquareCheck,
  Trash2,
  Undo2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSortableRow } from "@/components/ui/sortable";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { addDays, formatDayRelative, shortTimeAgo } from "@/lib/time";
import { cn, keepFocusOffPointer } from "@/lib/utils";
import { OrderMenu } from "./order-menu";
import type { Task, TaskView } from "./use-tasks";

export interface TaskRowActions {
  onStart: (task: Task) => void;
  onComplete: (task: Task) => void;
  onDrop: (task: Task) => void;
  onReopen: (task: Task) => void;
  onPromote: (task: Task) => void;
  onPlanToday: (task: Task) => void;
  onPlanFor: (task: Task) => void;
  onUnplan: (task: Task) => void;
  onSetCue: (task: Task) => void;
  onDelete: (task: Task) => void;
  onRestore: (task: Task) => void;
  onDeleteForever: (task: Task) => void;
}

interface TaskRowProps extends TaskRowActions {
  task: Task;
  view: TaskView;
  href: string;
  selectable: boolean;
  selecting: boolean;
  selected: boolean;
  held: boolean;
  canStart: boolean;
  today: string | undefined;
  // The mode's own actions, drawn by the screen that owns them. In the mode this is the whole of
  // the row's menu.
  bulkMenu?: ReactNode;
  onSelectStart: (task: Task) => void;
  onHeldChange: (id: string, held: boolean) => void;
  // Only an ordered view has an order to change, and the move is already bound to the neighbour
  // the server reads, so a row with neither is a row with nothing to reorder.
  onMoveUp?: (() => void) | undefined;
  onMoveDown?: (() => void) | undefined;
}

// A deleted task keeps the status it was deleted with, so the trash decides what a row offers
// rather than the status doing it.
function rowState(task: Task, view: TaskView) {
  const inTrash = task.deleted_at !== null || view === "deleted";
  return { inTrash, open: task.status === "open" && !inTrash };
}

// One slot, always the same width: the circle completes an open task and puts a finished one
// back, and a task that can do neither shows what it is instead of an empty space.
function StatusControl({
  task,
  view,
  selecting,
  held,
  onComplete,
  onReopen,
  onHeldChange,
}: {
  task: Task;
  view: TaskView;
  selecting: boolean;
  held: boolean;
  onComplete: (task: Task) => void;
  onReopen: (task: Task) => void;
  onHeldChange: (id: string, held: boolean) => void;
}) {
  const { inTrash, open } = rowState(task, view);

  // The leading slot carries one thing, and in the selection mode that one thing is the box: a
  // circle that completed a task under the pointer picking rows would be the wrong answer to the
  // same click. It is the slot a capture row puts its own box in, so the two lists stay one
  // geometry.
  if (selecting) {
    return (
      <span className="relative z-10 flex size-6 shrink-0 animate-in items-center justify-center duration-200 ease-out fade-in">
        <Checkbox
          aria-label={`Select ${task.title}`}
          checked={held}
          onChange={(event) => onHeldChange(task.id, event.target.checked)}
        />
      </span>
    );
  }

  // Nothing stands to the left of a deleted row either: the screen it is on is the trash, so a
  // glyph saying so on every row only costs the list the left margin every other list reads
  // against.
  if (inTrash) {
    return null;
  }

  // Nothing stands to the left of a draft's title. Being a draft is what the whole view is, so
  // the glyph that said so only cost the list its left margin.
  if (task.status === "draft") {
    return null;
  }

  const label = open ? `Complete ${task.title}` : `Reopen ${task.title}`;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          className="relative z-10 size-6 shrink-0 animate-in duration-200 ease-out fade-in hover:bg-background/80"
          onClick={() => (open ? onComplete(task) : onReopen(task))}
        >
          {open ? (
            <Circle className="size-4 text-muted-foreground/50" />
          ) : task.status === "dropped" ? (
            <CircleSlash className="size-4 text-muted-foreground" />
          ) : (
            <CircleCheck className="size-4 text-muted-foreground" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

// Shown as information, never as urgency: a deadline is a fact about the task and nothing here
// marks one overdue.
function RowMeta({ task, view, today }: { task: Task; view: TaskView; today: string | undefined }) {
  const { inTrash } = rowState(task, view);

  // The screen says these are deleted, so the slot spends itself on when it happened.
  if (inTrash) {
    return <span>{shortTimeAgo(task.deleted_at ?? task.updated_at)}</span>;
  }
  // The circle already says what the row is, so the slot spends itself on when instead: a
  // finished task reports when it finished and a draft when it was written. A cancelled task has
  // no such moment recorded, so that one still says the word.
  if (task.completed_at !== null) {
    return <span>{shortTimeAgo(task.completed_at)}</span>;
  }
  if (task.status === "dropped") {
    return <span>Cancelled</span>;
  }
  if (task.status === "draft") {
    return <span>{shortTimeAgo(task.created_at)}</span>;
  }
  if (task.deadline !== null) {
    // Inside a day is the one case a deadline stops being a fact and starts being news.
    const soon = today !== undefined && task.deadline <= addDays(today, 1);
    return (
      <span className={cn("flex items-center gap-1", soon && "text-destructive")}>
        <Hourglass className="size-3" aria-hidden />
        {formatDayRelative(task.deadline, today)}
      </span>
    );
  }
  return <span>{shortTimeAgo(task.created_at)}</span>;
}

function RowMenuItems({
  task,
  view,
  today,
  selectable,
  selecting,
  onSelectStart,
  ...actions
}: TaskRowActions & {
  task: Task;
  view: TaskView;
  today: string | undefined;
  selectable: boolean;
  selecting: boolean;
  onSelectStart: (task: Task) => void;
}) {
  const { inTrash, open } = rowState(task, view);

  // Selecting is a mode, and this is the door into it: the boxes are not standing on every row
  // waiting to be noticed, so the row's own menu is where picking more than one starts.
  const start =
    selectable && !selecting ? (
      <>
        <DropdownMenuItem onSelect={() => onSelectStart(task)}>
          <SquareCheck />
          Select
        </DropdownMenuItem>
        <DropdownMenuSeparator />
      </>
    ) : null;

  if (inTrash) {
    return (
      <>
        {start}
        <DropdownMenuItem onSelect={() => actions.onRestore(task)}>
          <Undo2 />
          Restore
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => actions.onDeleteForever(task)}>
          <Flame />
          Delete permanently
        </DropdownMenuItem>
      </>
    );
  }

  return (
    <>
      {start}
      {/* The label names which of the two acts this is: a task with no day is being given one,
          and a task that has one is being moved off it onto another. The control is the same
          either way, so the words are the only thing that can say which. */}
      {open && today !== undefined && task.planned_for !== today ? (
        <DropdownMenuItem onSelect={() => actions.onPlanToday(task)}>
          <CalendarPlus />
          {task.planned_for === null ? "Plan for today" : "Move to today"}
        </DropdownMenuItem>
      ) : null}
      {/* Any open task can be put on any day, including one already planned for today, which is
          how a day gets moved rather than only filled. */}
      {open ? (
        <DropdownMenuItem onSelect={() => actions.onPlanFor(task)}>
          <CalendarDays />
          {task.planned_for === null ? "Plan for a day..." : "Move to another day..."}
        </DropdownMenuItem>
      ) : null}
      {/* Next to Cancel task, which is the pair that used to read as one thing: this one keeps
          the task and takes its day, that one keeps nothing and ends it. */}
      {open && task.planned_for !== null ? (
        <DropdownMenuItem onSelect={() => actions.onUnplan(task)}>
          <CalendarOff />
          Take off the day
        </DropdownMenuItem>
      ) : null}
      {/* The cue is the task's, not the day's, so it is asked for here rather than only while a
          whole day is being planned. */}
      {open ? (
        <DropdownMenuItem onSelect={() => actions.onSetCue(task)}>
          <Bell />
          {task.trigger === null ? "Set a cue..." : "Change the cue..."}
        </DropdownMenuItem>
      ) : null}
      {open ? (
        <DropdownMenuItem onSelect={() => actions.onDrop(task)}>
          <CircleSlash />
          Cancel task
        </DropdownMenuItem>
      ) : null}
      {task.status === "draft" ? (
        <DropdownMenuItem onSelect={() => actions.onPromote(task)}>
          <CircleFadingArrowUp />
          Promote
        </DropdownMenuItem>
      ) : null}
      {task.status === "done" || task.status === "dropped" ? (
        <DropdownMenuItem onSelect={() => actions.onReopen(task)}>
          <Undo2 />
          Reopen
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onSelect={() => actions.onDelete(task)}>
        <Trash2 />
        Delete to trash
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => actions.onDeleteForever(task)}>
        <Flame />
        Delete permanently
      </DropdownMenuItem>
    </>
  );
}

function RowAction({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          disabled={disabled}
          className="size-7 hover:bg-background/80"
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function TaskRow({
  task,
  view,
  href,
  selectable,
  selecting,
  selected,
  held,
  canStart,
  today,
  bulkMenu,
  onSelectStart,
  onHeldChange,
  onMoveUp,
  onMoveDown,
  ...actions
}: TaskRowProps) {
  const [contextOpen, setContextOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const [menuPoint, setMenuPoint] = useState({ x: 0, y: 0 });
  const menuHeld = contextOpen || menuOpen || orderOpen;
  // A row with no move in either direction is a row with nothing to drag: the ends of a
  // one-task day, and every view that is not ordered by hand.
  const sortable = useSortableRow(task.id, onMoveUp === undefined && onMoveDown === undefined);
  const { inTrash, open } = rowState(task, view);
  // In the mode the menu answers for the selection and not for the row it was opened on: acting
  // on one row is what leaving the mode is for, and the pointer that opened this was picking.
  const items =
    selecting && bulkMenu !== undefined ? (
      bulkMenu
    ) : (
      <RowMenuItems
        task={task}
        view={view}
        today={today}
        selectable={selectable}
        selecting={selecting}
        onSelectStart={onSelectStart}
        {...actions}
      />
    );

  // The cap keeps a long line clear of the meta and of the actions that sit over it: those
  // are absolute, so without it the text runs underneath them.
  const labelClasses = cn(
    "flex min-w-0 max-w-[calc(100%_-_8rem)] flex-1 items-baseline gap-1.5 truncate rounded-sm text-left text-[0.8125rem] outline-none before:absolute before:inset-0 focus-visible:ring-[3px] focus-visible:ring-ring/50",
    !open && "text-muted-foreground",
    selected && "font-medium",
  );
  // A list is read for when each thing starts, which the next action never answered: it repeated
  // the first step, which the panel shows anyway and which says nothing about getting to it.
  const aside = task.trigger;
  const label = (
    <>
      <span className="truncate">{task.title}</span>
      {aside === null ? null : (
        <span className="truncate text-xs font-normal text-muted-foreground">{aside}</span>
      )}
    </>
  );

  return (
    <li
      ref={sortable.row.ref}
      style={sortable.row.style}
      className={cn(
        "group/row relative",
        // A row being dragged has to sit above the ones it is passing, or it slides under them.
        sortable.isDragging && "z-20 rounded-lg bg-muted shadow-lg",
      )}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: opens the row context menu */}
      <div
        className={cn(
          "relative flex h-10 items-center gap-2 rounded-lg px-2 outline-none transition-colors hover:bg-muted/50",
          // An open menu is the same state as a hover and has to look like one: the pointer is on
          // the menu and focus is inside it, portalled out of this row.
          menuHeld && "bg-muted/50",
          held && "bg-primary/[0.07]",
          selected && "bg-muted",
        )}
        onContextMenu={(event) => {
          event.preventDefault();
          // The menu that is about to open acts on the selection, so the row under the cursor
          // joins it first: right-clicking a row you had not picked and acting on everything but
          // that row is the one reading of this gesture nobody wants.
          if (selectable && selecting && !held) {
            onHeldChange(task.id, true);
          }
          setMenuPoint({ x: event.clientX, y: event.clientY });
          setContextOpen(true);
        }}
      >
        {selected ? (
          <span
            aria-hidden
            className="absolute top-1/2 left-0.5 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary"
          />
        ) : null}

        <StatusControl
          task={task}
          view={view}
          selecting={selectable && selecting}
          held={held}
          onComplete={actions.onComplete}
          onReopen={actions.onReopen}
          onHeldChange={onHeldChange}
        />

        {/* In the mode the whole row is the box: opening one task is what you came out of the mode
            to do, and a list you are picking from answers to the pick. */}
        {selectable && selecting ? (
          <button
            type="button"
            aria-pressed={held}
            className={labelClasses}
            onMouseDown={keepFocusOffPointer}
            onClick={() => onHeldChange(task.id, !held)}
          >
            {label}
          </button>
        ) : (
          <Link
            to={href}
            aria-current={selected ? "page" : undefined}
            className={labelClasses}
            onMouseDown={keepFocusOffPointer}
          >
            {label}
          </Link>
        )}

        {/* The actions are ghost buttons with nothing behind them, so what they cover has to be
            out of the way wherever they are up, not only where the row is hovered. */}
        <span
          className={cn(
            "pointer-events-none ml-auto flex shrink-0 items-center text-xs text-muted-foreground tabular-nums transition-opacity",
            // A phone cannot hover, so the actions stand there rather than hide and this gives
            // up the slot to them: an age is worth less than being able to reach the row at all.
            // In the mode there are no actions to make way for, so the fact stays put.
            !selecting &&
              "group-hover/row:opacity-0 group-focus-within/row:opacity-0 [@media(hover:none)]:opacity-0",
            !selecting && menuHeld && "opacity-0",
          )}
        >
          <RowMeta task={task} view={view} today={today} />
        </span>

        {/* In the mode these are not there at all: every one of them acts on this row alone,
            which is not what a list being picked from is answering. */}
        <span
          className={cn(
            "absolute inset-y-1 right-1 z-10 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100",
            "[@media(hover:none)]:opacity-100",
            menuHeld && "opacity-100",
            selecting && "hidden",
          )}
        >
          {onMoveUp === undefined && onMoveDown === undefined ? null : (
            <OrderMenu
              label={`Move ${task.title}`}
              size="icon-sm"
              className="hover:bg-background/80"
              open={orderOpen}
              handle={sortable.handle}
              onOpenChange={setOrderOpen}
              onMoveUp={onMoveUp}
              onMoveDown={onMoveDown}
            />
          )}
          {inTrash ? (
            <RowAction label={`Restore ${task.title}`} onClick={() => actions.onRestore(task)}>
              <Undo2 className="text-muted-foreground" />
            </RowAction>
          ) : null}
          {open ? (
            <RowAction
              label={`Start a session on ${task.title}`}
              // One session runs at a time, so the row refuses rather than letting the server
              // answer a request the client could already see was going to fail.
              disabled={!canStart}
              onClick={() => actions.onStart(task)}
            >
              <Play className="text-muted-foreground" />
            </RowAction>
          ) : null}
          {!inTrash && task.status === "draft" ? (
            <RowAction label={`Promote ${task.title}`} onClick={() => actions.onPromote(task)}>
              <CircleFadingArrowUp className="text-muted-foreground" />
            </RowAction>
          ) : null}
          <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Task actions"
                className="size-7 hover:bg-background/80"
              >
                <Ellipsis className="text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">{items}</DropdownMenuContent>
          </DropdownMenu>
        </span>
      </div>

      <DropdownMenu open={contextOpen} onOpenChange={setContextOpen}>
        {/* The anchor is portalled to the body, not left in the row: a transformed, filtered or
            contained ancestor is a containing block for a fixed element, and a dragged row is
            transformed, so the point would be measured from the row rather than from the
            viewport the pointer was reported in. */}
        {createPortal(
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Task actions"
              tabIndex={-1}
              className="fixed size-px overflow-hidden p-0 opacity-0"
              style={{ left: menuPoint.x, top: menuPoint.y }}
            />
          </DropdownMenuTrigger>,
          document.body,
        )}
        {/* The trigger is an invisible point under the cursor, so handing focus back to it on
            close would leave the row reading as held open. A right-click is a pointer gesture
            and the ellipsis is the keyboard door. */}
        <DropdownMenuContent align="start" onCloseAutoFocus={(event) => event.preventDefault()}>
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
