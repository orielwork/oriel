import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ComponentProps, useEffect, useRef } from "react";
import { type ChevronProps, type DayButtonProps, DayPicker } from "react-day-picker";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const dayCell = "size-10";

const dayButton = cn(
  buttonVariants({ variant: "ghost", size: "icon-sm" }),
  dayCell,
  "relative font-normal",
);

const navButton = cn(
  buttonVariants({ variant: "ghost", size: "icon-sm" }),
  "size-8 text-muted-foreground aria-disabled:pointer-events-none aria-disabled:opacity-40",
);

function CalendarChevron({ orientation, className }: ChevronProps) {
  const Glyph = orientation === "left" ? ChevronLeft : ChevronRight;
  return <Glyph className={cn("size-4", className)} />;
}

// The dot is a child of the button rather than a pseudo-element on the cell, so it takes the
// button's own colour: on a selected day that is the fill's foreground and on every other day the
// ordinary text colour, which is one rule instead of a palette per state. The cell is 40px so the
// dot has somewhere to sit without crowding the number. Focusing on the library's own terms is
// replicated here, or keyboard navigation stops moving.
function CalendarDayButton({ day: _day, modifiers, children, ...props }: DayButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (modifiers.focused) {
      ref.current?.focus();
    }
  }, [modifiers.focused]);

  return (
    <button ref={ref} {...props}>
      {children}
      {modifiers.marked ? (
        <span
          aria-hidden
          className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current opacity-60"
        />
      ) : null}
    </button>
  );
}

const calendarComponents = { Chevron: CalendarChevron, DayButton: CalendarDayButton };

// react-day-picker ships its own stylesheet, which this does not import: every element is named
// here instead, so the grid lands on the app's own tokens and radii rather than the library's.
// The modifier classes land on the `td`, which is why each one reaches its button as a child.
function Calendar({ className, classNames, ...props }: ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      data-slot="calendar"
      showOutsideDays
      className={cn("w-fit select-none", className)}
      classNames={{
        // The nav is a child of `months`, not of `month`, so `months` is what it anchors to: with
        // the `relative` a level too deep the arrows escaped the calendar entirely and landed on
        // whatever sat above it. Its buttons and the caption share a height, so overlaying the
        // first row puts the arrows on the caption's line.
        months: "relative flex flex-col gap-2",
        month: "flex flex-col gap-2",
        nav: "absolute inset-x-0 top-0 flex h-8 items-center justify-between",
        button_previous: navButton,
        button_next: navButton,
        month_caption: "flex h-8 items-center justify-center",
        caption_label: "text-sm font-medium",
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday: "w-10 text-xs font-normal text-muted-foreground",
        week: "mt-0.5 flex w-full",
        day: cn(dayCell, "p-0 text-center text-sm"),
        day_button: dayButton,
        // Today is marked with a ring rather than a fill, so a day that is both today and the
        // chosen one still reads as chosen: the two styles stack instead of fighting.
        today: "[&>button]:ring-1 [&>button]:ring-border [&>button]:ring-inset",
        selected:
          "[&>button]:bg-primary [&>button]:text-primary-foreground [&>button]:hover:bg-primary [&>button]:hover:text-primary-foreground",
        outside: "[&>button]:text-muted-foreground/50",
        disabled: "[&>button]:pointer-events-none [&>button]:opacity-40",
        hidden: "invisible",
        ...classNames,
      }}
      components={calendarComponents}
      {...props}
    />
  );
}

export { Calendar };
