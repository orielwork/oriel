import { useId, useState } from "react";
import { useOnScreen } from "@/hooks/use-on-screen";
import { cn } from "@/lib/utils";
import {
  type DailyStats,
  formatDayLong,
  formatDuration,
  formatMonth,
  HEAT_LEVELS,
  heatLevel,
  heatmapWeeks,
  plural,
  WEEKDAY_COUNT,
  weekdayAverageFocusMs,
  weekdayInitial,
  weekdayLabel,
  weekdayStats,
} from "./model";

const PATTERN_CARD =
  "flex min-w-0 flex-col gap-3 rounded-xl border bg-card/40 p-4 shadow-xs sm:p-5";

const HEAT_CLASSES = [
  "bg-muted",
  "bg-status-focus/25",
  "bg-status-focus/45",
  "bg-status-focus/70",
  "bg-status-focus",
] as const;

function heatClass(level: number): string {
  return HEAT_CLASSES[Math.min(level, HEAT_LEVELS)] ?? HEAT_CLASSES[0];
}

function describeCell(row: DailyStats): string {
  if (row.focus_ms === 0) {
    return "No session";
  }
  return `${formatDuration(row.focus_ms)} focus · ${row.sessions} ${plural(row.sessions, "session")}`;
}

function MonthRail({ weeks }: { weeks: ReturnType<typeof heatmapWeeks> }) {
  let previous = "";
  return (
    <div aria-hidden className="mb-1 flex gap-[3px]">
      {weeks.map((week) => {
        const anchor = week.find((cell) => cell.row !== null) ?? week[0];
        const month = anchor === undefined ? "" : formatMonth(anchor.day);
        const show = month !== previous;
        previous = month;
        return (
          <span
            key={anchor?.day ?? month}
            className="w-4 shrink-0 text-[0.625rem] whitespace-nowrap text-muted-foreground sm:w-5"
          >
            {show ? month : ""}
          </span>
        );
      })}
    </div>
  );
}

function FocusHeatmap({
  days,
  selectedDay,
  onSelectDay,
}: {
  days: DailyStats[];
  selectedDay: string;
  onSelectDay: (day: string) => void;
}) {
  const headingId = useId();
  const weeks = heatmapWeeks(days);
  const max = days.reduce((top, row) => Math.max(top, row.focus_ms), 0);
  const [hovered, setHovered] = useState<string | null>(null);
  // The cells take their colour once the card is on screen, week by week, so the calendar fills
  // in the direction it is read rather than being coloured in before it is looked at.
  const [card, drawn] = useOnScreen<HTMLElement>();
  const readoutDay = hovered ?? selectedDay;
  const readoutRow = days.find((row) => row.day === readoutDay);

  return (
    <section ref={card} aria-labelledby={headingId} className={PATTERN_CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="text-[0.8125rem] font-medium">
          Focus calendar
        </h2>
        <p className="text-xs text-muted-foreground">
          {max > 0 ? `Up to ${formatDuration(max)} in a day` : "No focus recorded"}
        </p>
      </div>

      <div className="min-w-0 overflow-x-auto" onPointerLeave={() => setHovered(null)}>
        <div className="w-fit">
          <MonthRail weeks={weeks} />
          <div className="flex gap-[3px]">
            <div
              aria-hidden
              className="mr-0.5 flex shrink-0 flex-col gap-[3px] text-[0.5625rem] leading-none text-muted-foreground"
            >
              {Array.from({ length: WEEKDAY_COUNT }, (_unused, index) => weekdayLabel(index)).map(
                (label, index) => (
                  <span key={label} className="flex h-4 items-center justify-end pr-0.5 sm:h-5">
                    {index % 2 === 0 ? weekdayInitial(index) : ""}
                  </span>
                ),
              )}
            </div>
            {weeks.map((week, column) => (
              <div key={week[0]?.day} className="flex shrink-0 flex-col gap-[3px]">
                {week.map((cell) => {
                  if (cell.row === null) {
                    return <span key={cell.day} aria-hidden className="size-4 sm:size-5" />;
                  }
                  const row = cell.row;
                  const selected = cell.day === selectedDay;
                  return (
                    <button
                      key={cell.day}
                      type="button"
                      aria-label={`${formatDayLong(cell.day)}: ${
                        row.focus_ms > 0 ? `${formatDuration(row.focus_ms)} focus` : "no session"
                      }`}
                      aria-pressed={selected}
                      onClick={() => onSelectDay(cell.day)}
                      onPointerEnter={() => setHovered(cell.day)}
                      onFocus={() => setHovered(cell.day)}
                      className={cn(
                        "size-4 rounded-[3px] outline-none transition-[transform,background-color,opacity] duration-300 ease-out hover:scale-115 focus-visible:ring-2 focus-visible:ring-ring/60 sm:size-5",
                        heatClass(heatLevel(row.focus_ms, max)),
                        !drawn && "scale-75 opacity-0",
                        selected && "ring-2 ring-foreground/60 ring-offset-1 ring-offset-card",
                      )}
                      style={{
                        // Bounded in the same way the chart's sweep is, so a year of weeks fills
                        // at the pace a month of them does.
                        transitionDelay: `${(column / Math.max(1, weeks.length - 1)) * 260}ms`,
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p aria-live="polite" className="min-h-4 text-[0.6875rem] text-muted-foreground">
          {readoutRow === undefined ? (
            ""
          ) : (
            <>
              <span className="font-medium text-foreground">{formatDayLong(readoutRow.day)}</span>
              {` · ${describeCell(readoutRow)}`}
            </>
          )}
        </p>
        <div
          aria-hidden
          className="flex items-center gap-1.5 text-[0.625rem] text-muted-foreground"
        >
          <span>Less</span>
          {HEAT_CLASSES.map((tone) => (
            <span key={tone} className={cn("size-2.5 rounded-[2px]", tone)} />
          ))}
          <span>More</span>
        </div>
      </div>
    </section>
  );
}

function WeekdayRhythm({ days }: { days: DailyStats[] }) {
  const headingId = useId();
  const [card, drawn] = useOnScreen<HTMLElement>();
  const stats = weekdayStats(days);
  const max = stats.reduce((top, stat) => Math.max(top, weekdayAverageFocusMs(stat)), 0);
  const best = stats.reduce((top, stat) =>
    weekdayAverageFocusMs(stat) > weekdayAverageFocusMs(top) ? stat : top,
  );

  return (
    <section ref={card} aria-labelledby={headingId} className={PATTERN_CARD}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="text-[0.8125rem] font-medium">
          Weekday rhythm
        </h2>
        <p className="text-xs text-muted-foreground">
          {max > 0 ? `${best.label} runs deepest` : "No focus recorded"}
        </p>
      </div>
      <dl className="flex flex-col gap-1.5">
        {stats.map((stat) => {
          const average = weekdayAverageFocusMs(stat);
          return (
            <div key={stat.index} className="flex items-center gap-2.5">
              <dt className="w-8 shrink-0 text-[0.6875rem] text-muted-foreground">{stat.label}</dt>
              <dd className="flex min-w-0 flex-1 items-center gap-2.5">
                <span aria-hidden className="h-2 min-w-0 flex-1 rounded-full bg-muted">
                  <span
                    className={cn(
                      "block h-full rounded-full transition-[width] duration-500 ease-out",
                      stat.index === best.index && max > 0
                        ? "bg-status-focus"
                        : "bg-status-focus/55",
                    )}
                    style={{
                      width: drawn && max > 0 ? `${(average / max) * 100}%` : "0%",
                      transitionDelay: `${stat.index * 40}ms`,
                    }}
                  />
                </span>
                <span className="w-24 shrink-0 text-right text-[0.6875rem] tabular-nums">
                  <span className="font-medium">{formatDuration(average)}</span>
                  <span className="text-muted-foreground"> avg</span>
                </span>
                <span className="hidden w-16 shrink-0 text-right text-[0.6875rem] text-muted-foreground tabular-nums sm:inline">
                  {stat.focusDays}/{stat.days} {plural(stat.days, "day")}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function ActivityPatterns({
  days,
  selectedDay,
  onSelectDay,
}: {
  days: DailyStats[];
  selectedDay: string;
  onSelectDay: (day: string) => void;
}) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <FocusHeatmap days={days} selectedDay={selectedDay} onSelectDay={onSelectDay} />
      <WeekdayRhythm days={days} />
    </div>
  );
}
