import { CalendarDays, Ellipsis, Sunset } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PlanForDialog } from "@/features/tasks/plan-for-dialog";
import { addDays } from "@/lib/time";
import { useCloseDay } from "./use-close-day";
import { useClosePreview } from "./use-close-preview";

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// The close acts on the workspace's own day and takes no date, so this stands on the day's own
// list and nowhere else: the screen is the review it used to have, and the day's open tasks are
// the rows above it.
export function CloseMenu({ day, openIds }: { day: string; openIds: string[] }) {
  const preview = useClosePreview();
  const close = useCloseDay();
  const [confirming, setConfirming] = useState(false);
  const [moving, setMoving] = useState(false);
  const counts = preview.data;
  const stillOpen = counts?.tasks_open ?? 0;
  // Only what is on screen can be moved by name, and a body that named some of the day would
  // return the rest. A day never holds a page of open tasks, so the control goes rather than
  // standing there refusing.
  const canMove = stillOpen > 0 && openIds.length >= stillOpen;

  return (
    <>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label="Day actions">
                <Ellipsis className="text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>More actions</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="start">
          <DropdownMenuItem disabled={close.isPending} onSelect={() => setConfirming(true)}>
            <Sunset />
            Close the day
          </DropdownMenuItem>
          {canMove ? (
            <DropdownMenuItem disabled={close.isPending} onSelect={() => setMoving(true)}>
              <CalendarDays />
              Close and move...
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* The question is what happens to the day, not whether anything is destroyed, so the
          button is the ordinary one: the work moves, it does not go. */}
      <ConfirmDialog
        open={confirming}
        title="Close the day?"
        confirmLabel="Close the day"
        tone="default"
        onOpenChange={setConfirming}
        onConfirm={() => {
          close.mutate({ ids: openIds, moveTo: null });
          setConfirming(false);
        }}
      >
        <p>
          {counts === undefined
            ? "Reading the day..."
            : counts.tasks_planned === 0
              ? "Nothing was planned for today."
              : `Today holds ${plural(counts.tasks_planned, "task")}: ${counts.tasks_done} done, ${counts.tasks_dropped} cancelled, ${counts.tasks_open} still open.`}
        </p>
        <p>
          {stillOpen === 0
            ? "Nothing is still open, so closing records the day and moves nothing."
            : `${plural(stillOpen, "task")} ${stillOpen === 1 ? "goes" : "go"} back to the backlog, keeping no day. Anything you want to keep dated, move to another day first.`}
        </p>
      </ConfirmDialog>

      {/* Picking the day is the whole decision here, and nothing loses its day, so there is no
          second question over it. */}
      <PlanForDialog
        open={moving}
        title="Move what is left to a day"
        subject={`${plural(stillOpen, "task")} still open`}
        value={null}
        today={day}
        notBefore={addDays(day, 1)}
        onOpenChange={setMoving}
        onPick={(picked) => {
          setMoving(false);
          close.mutate({ ids: openIds, moveTo: picked });
        }}
      />
    </>
  );
}
