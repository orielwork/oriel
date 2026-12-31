import { BrushCleaning, Ellipsis } from "lucide-react";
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
import { useClearProcessedCaptures } from "./use-capture-actions";
import { useHasProcessed } from "./use-captures";

export function CapturesMenu() {
  const clear = useClearProcessedCaptures();
  // Nothing processed means nothing to clear, and a live control that can only answer "there was
  // nothing" is a question the screen already knows the answer to.
  const hasProcessed = useHasProcessed();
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
                aria-label="Inbox actions"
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
            disabled={clear.isPending || hasProcessed === false}
            onSelect={() => setConfirming(true)}
          >
            <BrushCleaning />
            Clear processed
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirming}
        title="Clear processed captures?"
        confirmLabel="Clear processed"
        onOpenChange={setConfirming}
        onConfirm={() => {
          clear.mutate();
          setConfirming(false);
        }}
      >
        <p>
          Processed captures will be moved to the trash. They'll be permanently deleted after the
          retention period. This action applies to all processed captures and can't be undone.
        </p>
      </ConfirmDialog>
    </>
  );
}
