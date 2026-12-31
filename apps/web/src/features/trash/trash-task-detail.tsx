import { Ellipsis, Flame, Undo2 } from "lucide-react";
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
import { CaptureActionsSkeleton } from "@/features/captures/capture-skeleton";
import { useTask } from "@/features/tasks/use-task";
import { useDeleteTaskPermanently, useRestoreTask } from "@/features/tasks/use-task-actions";

export function TrashTaskActions({ id, onGone }: { id: string; onGone: () => void }) {
  const query = useTask(id, true);
  const restore = useRestoreTask();
  const removeForever = useDeleteTaskPermanently();
  const [confirming, setConfirming] = useState(false);

  // Restore and the menu is all a deleted task carries, and the header reflows if the space is
  // not held while they load.
  if (query.isPending) return <CaptureActionsSkeleton buttons={2} />;
  if (!query.data) return null;
  const task = query.data;

  return (
    <>
      <div className="flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Restore"
              onClick={() => {
                restore.mutate(task.id);
                onGone();
              }}
            >
              <Undo2 className="text-muted-foreground" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Restore</TooltipContent>
        </Tooltip>

        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More actions">
                  <Ellipsis className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>More actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>
              <Flame />
              Delete permanently
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ConfirmDialog
        open={confirming}
        title="Delete permanently?"
        confirmLabel="Delete permanently"
        onOpenChange={setConfirming}
        onConfirm={() => {
          removeForever.mutate(task.id);
          setConfirming(false);
          onGone();
        }}
      >
        <p>
          This task goes for good, with its steps and any sessions it recorded. There is no undo.
        </p>
      </ConfirmDialog>
    </>
  );
}
