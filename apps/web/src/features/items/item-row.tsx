import { Archive, Check, Ellipsis, Link2, Trash2, Undo2 } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { inboxHref } from "./item-href";
import type { QuickOutcome } from "./use-item-actions";
import { canReopen, type Item, type ItemView } from "./use-items";

export const outcomeLabels: Record<NonNullable<Item["outcome"]>, string> = {
  task: "Task",
  reference: "Reference",
  discarded: "Discarded",
  done_now: "Done",
};

interface ItemRowProps {
  item: Item;
  view: ItemView;
  selected: boolean;
  reopening: boolean;
  onProcess: (item: Item) => void;
  onDecide: (item: Item, outcome: QuickOutcome) => void;
  onReopen: (item: Item) => void;
  onDelete: (item: Item) => void;
}

export function ItemRow({
  item,
  view,
  selected,
  reopening,
  onProcess,
  onDecide,
  onReopen,
  onDelete,
}: ItemRowProps) {
  const unprocessed = item.outcome === null;

  return (
    <li className="group/row flex items-start gap-1">
      <Link
        to={inboxHref(view, item.id)}
        aria-current={selected ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg px-2 py-1.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50",
          selected && "bg-muted",
        )}
      >
        <span className="line-clamp-2 text-[13px] break-words">{item.text}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>{timeAgo(item.created_at)}</span>
          {item.outcome === null ? null : (
            <>
              <span aria-hidden>·</span>
              <span>{outcomeLabels[item.outcome]}</span>
            </>
          )}
          {item.links.length > 0 ? (
            <>
              <Link2 aria-hidden className="size-3 shrink-0" />
              <span className="sr-only">Has a link</span>
            </>
          ) : null}
        </span>
      </Link>

      <div className="flex shrink-0 items-center gap-0.5 py-1.5">
        {unprocessed ? (
          <Button variant="outline" size="xs" onClick={() => onProcess(item)}>
            Process
          </Button>
        ) : null}
        {canReopen(item) ? (
          <Button
            variant="ghost"
            size="xs"
            aria-busy={reopening}
            disabled={reopening}
            onClick={() => onReopen(item)}
          >
            <Undo2 />
            Reopen
          </Button>
        ) : null}

        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Item actions"
                  className="transition-opacity md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 md:aria-expanded:opacity-100"
                >
                  <Ellipsis className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Item actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            {unprocessed ? (
              <>
                <DropdownMenuItem onSelect={() => onDecide(item, "reference")}>
                  <Archive />
                  Keep as a reference
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onDecide(item, "done_now")}>
                  <Check />
                  Done already
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onDecide(item, "discarded")}>
                  <Trash2 />
                  Discard
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            ) : null}
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(item)}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
