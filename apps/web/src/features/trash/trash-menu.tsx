import { Ellipsis, Flame } from "lucide-react";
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
import { useEmptyTrash } from "./use-empty-trash";

// The action is the screen's, not a view's: half an emptied trash is not a state worth being
// able to reach, so it sits beside the title rather than inside Captures or Tasks.
export function TrashMenu() {
  const empty = useEmptyTrash();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0"
                aria-label="Deleted actions"
              >
                <Ellipsis className="text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>More actions</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="start">
          <DropdownMenuItem
            variant="destructive"
            disabled={empty.isPending}
            onSelect={() => setConfirming(true)}
          >
            <Flame />
            Empty trash
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirming}
        title="Empty the trash?"
        confirmLabel="Empty trash"
        onOpenChange={setConfirming}
        onConfirm={() => {
          empty.mutate();
          setConfirming(false);
        }}
      >
        <p>
          Every deleted capture and task goes for good, with the steps and sessions that belong to
          them. Nothing here is restorable afterwards, and there is no undo.
        </p>
      </ConfirmDialog>
    </>
  );
}
