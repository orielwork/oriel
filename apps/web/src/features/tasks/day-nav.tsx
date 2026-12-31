import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DayPanel } from "@/components/ui/day-panel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { addDays, formatDay } from "@/lib/time";
import { usePlannedMonth } from "./use-planned-days";

// The day is a place the list is read from rather than a mode it is put into, so moving between
// days is a pair of arrows and a date, the way every calendar anyone has used already works.
export function DayNav({
  day,
  today,
  onDayChange,
}: {
  day: string;
  today: string | undefined;
  onDayChange: (day: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const planned = usePlannedMonth(day, open);
  const onToday = today !== undefined && day === today;

  return (
    <div className="flex min-w-0 items-center gap-0.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-7 shrink-0"
            aria-label="The day before"
            onClick={() => onDayChange(addDays(day, -1))}
          >
            <ChevronLeft className="text-muted-foreground" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>The day before</TooltipContent>
      </Tooltip>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 min-w-0 gap-1.5 px-2 text-xs">
            <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{onToday ? "Today" : formatDay(day)}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-0">
          <DayPanel
            value={day}
            today={today}
            marked={planned.marked}
            onMonthChange={planned.onMonthChange}
            onPick={(picked) => {
              onDayChange(picked);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-7 shrink-0"
            aria-label="The day after"
            onClick={() => onDayChange(addDays(day, 1))}
          >
            <ChevronRight className="text-muted-foreground" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>The day after</TooltipContent>
      </Tooltip>
    </div>
  );
}
