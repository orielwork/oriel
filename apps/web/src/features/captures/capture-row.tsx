import {
  CircleSlash,
  Ellipsis,
  Flame,
  ListPlus,
  SquareCheck,
  Trash2,
  Undo2,
  WandSparkles,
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useExitDelay } from "@/hooks/use-exit-delay";
import { shortTimeAgo } from "@/lib/time";
import { cn, keepFocusOffPointer } from "@/lib/utils";
import { type Capture, type CaptureView, canReopen } from "./use-captures";

// Long enough to read as the list changing shape, short enough that the row you meant to tick is
// tickable by the time you reach it.
const MODE_MS = 200;

interface CaptureRowActions {
  onProcess: (capture: Capture) => void;
  onAddToTask: (capture: Capture) => void;
  onDismiss: (capture: Capture) => void;
  onReopen: (capture: Capture) => void;
  onDelete: (capture: Capture) => void;
  onDeleteForever: (capture: Capture) => void;
  onRestore: (capture: Capture) => void;
}

interface CaptureRowProps extends CaptureRowActions {
  capture: Capture;
  view: CaptureView;
  href: string;
  selectable: boolean;
  selecting: boolean;
  selected: boolean;
  held: boolean;
  reopening: boolean;
  // The mode's own actions, drawn by the screen that owns them. In the mode this is the whole of
  // the row's menu.
  bulkMenu?: ReactNode;
  onSelectStart: (capture: Capture) => void;
  onHeldChange: (id: string, held: boolean) => void;
}

// A row shows one thing. A titled capture shows its title and keeps its text for the detail; an
// untitled one shows the text, in the muted colour the text has anywhere else, because it is the
// body standing in for a name rather than a name.
function rowLabel(capture: Capture): { label: string; titled: boolean } {
  const title = capture.title?.trim() ?? "";
  return title === ""
    ? { label: capture.text.replace(/\s+/g, " ").trim(), titled: false }
    : { label: title, titled: true };
}

function RowMenuItems({
  capture,
  view,
  reopening,
  selectable,
  selecting,
  onSelectStart,
  ...actions
}: CaptureRowActions & {
  capture: Capture;
  view: CaptureView;
  reopening: boolean;
  selectable: boolean;
  selecting: boolean;
  onSelectStart: (capture: Capture) => void;
}) {
  // Selecting is a mode, and this is the door into it: the boxes are not standing on every row
  // waiting to be noticed, so the row's own menu is where picking more than one starts.
  const start =
    selectable && !selecting ? (
      <>
        <DropdownMenuItem onSelect={() => onSelectStart(capture)}>
          <SquareCheck />
          Select
        </DropdownMenuItem>
        <DropdownMenuSeparator />
      </>
    ) : null;

  if (view === "deleted") {
    return (
      <>
        {start}
        <DropdownMenuItem onSelect={() => actions.onRestore(capture)}>
          <Undo2 />
          Restore
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => actions.onDeleteForever(capture)}>
          <Flame />
          Delete permanently
        </DropdownMenuItem>
      </>
    );
  }

  const unprocessed = capture.processed_at === null;

  return (
    <>
      {start}
      {unprocessed ? (
        <>
          <DropdownMenuItem onSelect={() => actions.onProcess(capture)}>
            <WandSparkles />
            Create task
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => actions.onAddToTask(capture)}>
            <ListPlus />
            Add to task
          </DropdownMenuItem>
        </>
      ) : null}
      {canReopen(capture) ? (
        <DropdownMenuItem disabled={reopening} onSelect={() => actions.onReopen(capture)}>
          <Undo2 />
          Reopen
        </DropdownMenuItem>
      ) : null}
      {unprocessed ? (
        <DropdownMenuItem onSelect={() => actions.onDismiss(capture)}>
          <CircleSlash />
          Not relevant
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onSelect={() => actions.onDelete(capture)}>
        <Trash2 />
        Delete to trash
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => actions.onDeleteForever(capture)}>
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

export function CaptureRow({
  capture,
  view,
  href,
  selectable,
  selecting,
  selected,
  held,
  reopening,
  bulkMenu,
  onSelectStart,
  onHeldChange,
  ...actions
}: CaptureRowProps) {
  const inTrash = view === "deleted";
  const unprocessed = capture.processed_at === null;
  const [contextOpen, setContextOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPoint, setMenuPoint] = useState({ x: 0, y: 0 });
  const open = contextOpen || menuOpen;
  // The box outlives the mode by the length of the transition, so it shrinks away with the slot
  // rather than vanishing from a slot that is still closing.
  const boxMounted = useExitDelay(selectable && selecting, MODE_MS);
  const { label, titled } = rowLabel(capture);
  // In the mode the menu answers for the selection and not for the row it was opened on: acting
  // on one row is what leaving the mode is for, and the pointer that opened this was picking.
  const items =
    selecting && bulkMenu !== undefined ? (
      bulkMenu
    ) : (
      <RowMenuItems
        capture={capture}
        view={view}
        reopening={reopening}
        selectable={selectable}
        selecting={selecting}
        onSelectStart={onSelectStart}
        {...actions}
      />
    );

  // The cap is what keeps a long line clear of the age and of the actions that sit over it: the
  // actions are absolute, so without it the text runs underneath them. It is measured from the
  // row rather than fixed, so a wider window still spends the width on the text.
  const labelClasses = cn(
    "min-w-0 max-w-[calc(100%_-_7rem)] flex-1 truncate rounded-sm text-left text-[0.8125rem] outline-none before:absolute before:inset-0 focus-visible:ring-[3px] focus-visible:ring-ring/50",
    !titled && "text-muted-foreground",
    selected && "font-medium",
  );

  return (
    <li className="group/row relative">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: opens the row context menu */}
      <div
        className={cn(
          "relative flex h-10 items-center gap-2 rounded-lg px-2 outline-none transition-colors",
          // An open menu is the same state as a hover and has to look like one. The pointer has
          // moved onto the menu and focus is inside it, portalled out of this row, so neither the
          // hover nor the focus-within the rest of the row keys off still applies.
          open && "bg-muted/50",
          held ? "bg-primary/[0.07]" : "hover:bg-muted/50",
          selected && "bg-muted",
        )}
        onContextMenu={(event) => {
          event.preventDefault();
          // The menu that is about to open acts on the selection, so the row under the cursor
          // joins it first: right-clicking a row you had not picked and acting on everything but
          // that row is the one reading of this gesture nobody wants.
          if (selecting && !held) {
            onHeldChange(capture.id, true);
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

        {/* The box takes its slot only in the mode, and the label stands flush at the row's edge
            the rest of the time: a column reserved for a control that is not there is an indent
            the whole list pays for. The slot opens and closes rather than appearing, so the list
            slides between the two shapes instead of jumping; the negative margin is what cancels
            the row's own gap while it is shut, or a closed slot would still indent every row. */}
        {selectable ? (
          <span
            className={cn(
              "relative z-10 flex shrink-0 items-center justify-center overflow-hidden transition-[width,margin,opacity] duration-200 ease-out",
              selecting ? "w-4 opacity-100" : "-mr-2 w-0 opacity-0",
            )}
          >
            {boxMounted ? (
              <Checkbox
                aria-label={`Select ${label}`}
                checked={held}
                onChange={(event) => onHeldChange(capture.id, event.target.checked)}
              />
            ) : null}
          </span>
        ) : null}

        {/* In the mode the whole row is the box: reading one capture is what you came out of the
            mode to do, and a list you are picking from answers to the pick. */}
        {selecting ? (
          <button
            type="button"
            aria-pressed={held}
            className={labelClasses}
            onMouseDown={keepFocusOffPointer}
            onClick={() => onHeldChange(capture.id, !held)}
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

        {/* The actions are ghost buttons with nothing behind them, so the age has to be out of
            the way wherever they are up, not only where the row is hovered. */}
        <span
          className={cn(
            "pointer-events-none ml-auto shrink-0 text-xs text-muted-foreground tabular-nums transition-opacity",
            // In the mode there are no actions to make way for, so the age stays put.
            !selecting && "group-hover/row:opacity-0 group-focus-within/row:opacity-0",
            !selecting && open && "opacity-0",
          )}
        >
          {shortTimeAgo(capture.created_at)}
        </span>

        {/* The actions sit over the timestamp rather than beside it: a column wide enough for them
            would be reserved on every row, in every view, for a control only a pointer reaches.
            In the mode they are not there at all: every one of them acts on this row alone, which
            is not what a list being picked from is answering. */}
        <span
          className={cn(
            "absolute inset-y-1 right-1 z-10 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100",
            open && "opacity-100",
            selecting && "hidden",
          )}
        >
          {inTrash ? (
            <RowAction label="Restore" onClick={() => actions.onRestore(capture)}>
              <Undo2 className="text-muted-foreground" />
            </RowAction>
          ) : null}
          {!inTrash && unprocessed ? (
            <>
              <RowAction label="Create task" onClick={() => actions.onProcess(capture)}>
                <WandSparkles className="text-muted-foreground" />
              </RowAction>
              <RowAction label="Add to task" onClick={() => actions.onAddToTask(capture)}>
                <ListPlus className="text-muted-foreground" />
              </RowAction>
            </>
          ) : null}
          {!inTrash && canReopen(capture) ? (
            <RowAction
              label="Reopen"
              disabled={reopening}
              onClick={() => actions.onReopen(capture)}
            >
              <Undo2 className="text-muted-foreground" />
            </RowAction>
          ) : null}
          <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Capture actions"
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
            contained ancestor is a containing block for a fixed element, and the point would
            then be measured from that ancestor rather than from the viewport the pointer was
            reported in. */}
        {createPortal(
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Capture actions"
              tabIndex={-1}
              className="fixed size-px overflow-hidden p-0 opacity-0"
              style={{ left: menuPoint.x, top: menuPoint.y }}
            />
          </DropdownMenuTrigger>,
          document.body,
        )}
        {/* The trigger is an invisible point under the cursor, so handing focus back to it on
            close left the row looking held open until something else took focus. A right-click
            is a pointer gesture and the ellipsis is the keyboard door, so this one returns focus
            nowhere. */}
        <DropdownMenuContent align="start" onCloseAutoFocus={(event) => event.preventDefault()}>
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
