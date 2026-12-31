import { Hourglass, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DayPanel } from "@/components/ui/day-panel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDay } from "@/lib/time";
import { cn } from "@/lib/utils";

export function DateToken({
  value,
  onChange,
  label,
  today,
  urgent = false,
  disabled = false,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
  today?: string | undefined;
  // A deadline inside a day is the one date worth colouring: read as a fact everywhere else, but
  // here it is about to stop being one.
  urgent?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pressing = urgent
    ? "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20"
    : undefined;
  const set = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <span className="inline-flex items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant={value === null ? "ghost" : "outline"}
                size={value === null ? "icon-sm" : "xs"}
                disabled={disabled}
                aria-label={value === null ? `Set ${label.toLowerCase()}` : label}
                className={cn(
                  value === null ? undefined : "h-8 rounded-r-none border-r-0 pr-2",
                  pressing,
                )}
              >
                <Hourglass
                  className={cn("size-4", urgent ? "text-destructive" : "text-muted-foreground")}
                />
                {value === null ? null : formatDay(value)}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>{value === null ? `Set ${label.toLowerCase()}` : label}</TooltipContent>
        </Tooltip>
        <PopoverContent className="w-auto p-0">
          <DayPanel value={value} today={today} onPick={set} />
        </PopoverContent>
      </Popover>
      {value === null ? null : (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={disabled}
              aria-label={`Clear ${label.toLowerCase()}`}
              className={cn("h-8 rounded-l-none px-1.5", pressing)}
              onClick={() => onChange(null)}
            >
              <X className={urgent ? "text-destructive" : "text-muted-foreground"} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{`Clear ${label.toLowerCase()}`}</TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}
