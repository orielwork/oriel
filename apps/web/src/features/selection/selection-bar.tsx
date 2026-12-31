import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Selection } from "./use-selection";

// An action is declared once and drawn twice, as the bar's icon and as a line in a row's own
// menu, because what the mode can do does not depend on where it was reached from. Two lists of
// the same actions would drift, and the row's menu is the one a right-click lands on.
export interface SelectionActionSpec {
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  destructive?: boolean;
  onRun: () => void;
}

function BarAction({ action }: { action: SelectionActionSpec }) {
  const { icon: Icon } = action;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={action.label}
          disabled={action.disabled === true}
          onClick={action.onRun}
        >
          <Icon
            className={action.destructive === true ? "text-destructive" : "text-muted-foreground"}
          />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{action.label}</TooltipContent>
    </Tooltip>
  );
}

// In the mode a row's menu answers for the selection, not for the row it was opened on: an action
// on one row is what leaving the mode is for, and a menu offering both would act on whichever the
// pointer happened to be over.
export function SelectionRowMenu({
  selection,
  actions,
}: {
  selection: Selection;
  actions: SelectionActionSpec[];
}) {
  return (
    <>
      {actions.map((action) => (
        <DropdownMenuItem
          key={action.label}
          variant={action.destructive === true ? "destructive" : "default"}
          disabled={action.disabled === true}
          onSelect={action.onRun}
        >
          <action.icon />
          {action.label}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={selection.end}>
        <X />
        Clear selection
      </DropdownMenuItem>
    </>
  );
}

// The bar stands where the view tabs do, because a selection is a mode the screen is in: tabs
// left under it would change what it applies to.
export function SelectionBar({
  selection,
  ids,
  actions,
}: {
  selection: Selection;
  ids: string[];
  actions: SelectionActionSpec[];
}) {
  // A row can leave the list while its id is still held, so what the bar counts is the selection
  // intersected with what is actually there.
  const chosen = ids.filter((id) => selection.ids.has(id));

  return (
    <>
      <span className="mr-auto text-xs text-muted-foreground">{chosen.length} selected</span>
      <div className="flex items-center gap-0">
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
          onClick={() => selection.hold(new Set(ids))}
        >
          Select all
        </Button>
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
          onClick={() => selection.hold(new Set(ids.filter((id) => !selection.ids.has(id))))}
        >
          Invert
        </Button>
      </div>
      <div className="flex items-center">
        {actions.map((action) => (
          <BarAction key={action.label} action={action} />
        ))}
        <BarAction action={{ label: "Clear selection", icon: X, onRun: selection.end }} />
      </div>
    </>
  );
}
