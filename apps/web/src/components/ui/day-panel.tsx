import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { addDays, dateToDay, dayToDate, todayDay } from "@/lib/time";

const quick: { label: string; days: number }[] = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "Next week", days: 7 },
];

// One size and one layout wherever a day is chosen, so the grid that picks a deadline, the one
// that moves between days and the one that plans a task are the same control.
// The workspace owns what today is, so the quick options count from its day and the grid marks
// that day rather than whatever the browser's clock happens to say.
export function DayPanel({
  value,
  today,
  notBefore,
  marked,
  onMonthChange,
  onPick,
}: {
  value: string | null;
  today?: string | undefined;
  // Set where a day in the past would mean nothing, which is planning and not a deadline.
  notBefore?: string | undefined;
  // The days that already hold something, drawn as a dot under the date. The caller owns the
  // read, because which days those are is a question about tasks and this is a date grid.
  marked?: ReadonlySet<string> | undefined;
  onMonthChange?: ((month: Date) => void) | undefined;
  onPick: (day: string) => void;
}) {
  const from = today ?? todayDay();
  // `exactOptionalPropertyTypes` is on, so an absent day has to be an absent prop rather than one
  // set to undefined, which is what the conditional spreads below are for.
  const todayAt = dayToDate(from);
  const chosen = value === null ? undefined : dayToDate(value);
  const opening = dayToDate(value ?? from);
  const earliest = notBefore === undefined ? undefined : dayToDate(notBefore);
  const dots = [...(marked ?? [])].flatMap((day) => {
    const at = dayToDate(day);
    return at === undefined ? [] : [at];
  });

  return (
    <div className="flex flex-col gap-2 p-2">
      {/* Pressed far more often than any particular date, so at the size it is pressed at: the
          grid below is for the day these three cannot name. */}
      <div className="flex flex-wrap justify-center gap-1">
        {quick.map((option) => {
          const at = addDays(from, option.days);
          return (
            <Button
              key={option.label}
              type="button"
              variant="outline"
              size="sm"
              // A day the grid refuses cannot be offered by the row above it: the close carries
              // to a later day only, which puts Today behind the floor.
              disabled={notBefore !== undefined && at < notBefore}
              className="h-7 text-xs"
              onClick={() => onPick(at)}
            >
              {option.label}
            </Button>
          );
        })}
      </div>
      <Calendar
        mode="single"
        autoFocus
        {...(todayAt ? { today: todayAt } : {})}
        {...(opening ? { defaultMonth: opening } : {})}
        {...(chosen ? { selected: chosen } : {})}
        {...(earliest ? { disabled: { before: earliest } } : {})}
        {...(onMonthChange === undefined ? {} : { onMonthChange })}
        modifiers={{ marked: dots }}
        onSelect={(picked) => {
          if (picked !== undefined) {
            onPick(dateToDay(picked));
          }
        }}
      />
    </div>
  );
}
