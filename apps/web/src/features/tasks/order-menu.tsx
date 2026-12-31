import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import type { MouseEvent, PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface DragHandle {
  ref: (node: HTMLElement | null) => void;
  "aria-roledescription": string | undefined;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  wasDrag: (event: { clientX: number; clientY: number }) => boolean;
}

// Both moves sit behind one handle rather than standing in the row as two buttons: an ordered
// list is read far more often than it is reordered, and the arrows charged every row for it.
// The handle is also where a drag starts, so the press is shared: moving a few pixels is a drag,
// and releasing without moving is a click that opens the menu. The menu is what a keyboard gets,
// since Enter cannot be both a drag and an open.
// The open state is the caller's, because the actions the handle sits among are revealed on
// hover and focus, and the menu portals both out of the row.
export function OrderMenu({
  label,
  open,
  size = "icon-xs",
  className,
  handle,
  onOpenChange,
  onMoveUp,
  onMoveDown,
}: {
  label: string;
  open: boolean;
  size?: "icon-xs" | "icon-sm";
  className?: string | undefined;
  handle?: DragHandle | undefined;
  onOpenChange: (open: boolean) => void;
  onMoveUp: (() => void) | undefined;
  onMoveDown: (() => void) | undefined;
}) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size={size}
              aria-label={label}
              ref={handle?.ref}
              aria-roledescription={handle?.["aria-roledescription"]}
              className={cn(
                size === "icon-xs" ? "size-6" : "size-7",
                handle === undefined ? undefined : "cursor-grab touch-none active:cursor-grabbing",
                className,
              )}
              onPointerDown={handle?.onPointerDown}
              onClick={(event: MouseEvent<HTMLButtonElement>) => {
                // Without a handle nothing suppressed the trigger's own pointer down, so the menu
                // has already been opened by it and toggling here would shut it again.
                if (handle === undefined) {
                  return;
                }
                // A drag ends in a click too, and that one is the drag's rather than a request
                // for the menu.
                if (handle.wasDrag(event)) {
                  return;
                }
                onOpenChange(!open);
              }}
            >
              <GripVertical className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={onMoveUp === undefined} onSelect={() => onMoveUp?.()}>
          <ArrowUp />
          Move up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={onMoveDown === undefined} onSelect={() => onMoveDown?.()}>
          <ArrowDown />
          Move down
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
