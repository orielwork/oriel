import { CircleSlash, Ellipsis, Flame, Link2, Trash2, Undo2 } from "lucide-react";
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
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { inboxHref } from "./capture-href";
import { type Capture, type CaptureView, canReopen } from "./use-captures";

interface CaptureRowProps {
  capture: Capture;
  view: CaptureView;
  selected: boolean;
  reopening: boolean;
  onProcess: (capture: Capture) => void;
  onDismiss: (capture: Capture) => void;
  onReopen: (capture: Capture) => void;
  onDelete: (capture: Capture) => void;
  onDeleteForever: (capture: Capture) => void;
  onRestore: (capture: Capture) => void;
}

export function CaptureRow({
  capture,
  view,
  selected,
  reopening,
  onProcess,
  onDismiss,
  onReopen,
  onDelete,
  onDeleteForever,
  onRestore,
}: CaptureRowProps) {
  const processedAt = capture.processed_at;
  const unprocessed = processedAt === null;
  const inTrash = view === "deleted";
  const [params] = useSearchParams();
  const q = params.get("q")?.trim() || undefined;

  return (
    <li className="group/row flex items-start gap-1">
      <Link
        to={inboxHref(view, capture.id, q)}
        aria-current={selected ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg px-2 py-1.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50",
          selected && "bg-muted",
        )}
      >
        <span className="line-clamp-2 text-[13px] break-words">
          {capture.title ?? capture.text}
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>{timeAgo(capture.created_at)}</span>
          {processedAt === null ? null : (
            <>
              <span aria-hidden>·</span>
              <span>Processed {timeAgo(processedAt)}</span>
            </>
          )}
          {capture.links.length > 0 ? (
            <>
              <Link2 aria-hidden className="size-3 shrink-0" />
              <span className="sr-only">Has a link</span>
            </>
          ) : null}
        </span>
      </Link>

      <div className="flex shrink-0 items-center gap-0.5 py-1.5">
        {unprocessed && !inTrash ? (
          <Button variant="outline" size="xs" onClick={() => onProcess(capture)}>
            Process
          </Button>
        ) : null}
        {canReopen(capture) && !inTrash ? (
          <Button
            variant="ghost"
            size="xs"
            aria-busy={reopening}
            disabled={reopening}
            onClick={() => onReopen(capture)}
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
                  aria-label="Capture actions"
                  className="transition-opacity md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 md:aria-expanded:opacity-100"
                >
                  <Ellipsis className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Capture actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            {/* In the trash the row is already deleted, so processing it or deleting it again are
                not things to offer: what is left is putting it back or finishing the job. */}
            {inTrash ? (
              <>
                <DropdownMenuItem onSelect={() => onRestore(capture)}>
                  <Undo2 />
                  Restore
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => onDeleteForever(capture)}>
                  <Flame />
                  Delete permanently
                </DropdownMenuItem>
              </>
            ) : (
              <>
                {unprocessed ? (
                  <>
                    <DropdownMenuItem onSelect={() => onDismiss(capture)}>
                      <CircleSlash />
                      Not relevant
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                <DropdownMenuItem variant="destructive" onSelect={() => onDelete(capture)}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => onDeleteForever(capture)}>
                  <Flame />
                  Delete permanently
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
