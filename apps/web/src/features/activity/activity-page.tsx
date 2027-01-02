import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  ChartColumn,
  CircleCheck,
  Clock,
  Inbox,
  type LucideIcon,
  Minus,
  TriangleAlert,
} from "lucide-react";
import { useId, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ViewTransition } from "@/components/layout/view-transition";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { cn } from "@/lib/utils";
import { inboxScreen } from "@/routes/screens";
import { ActivityChart, type ActivityChartMetric } from "./activity-chart";
import { DaysPanel, FlowPanel, focusPerDayCaption, SessionsPanel } from "./activity-panels";
import { ActivityPatterns } from "./activity-patterns";
import {
  ACTIVITY_RANGE_OPTIONS,
  type ActivityDelta,
  type ActivityRange,
  type ActivitySummary,
  type DailyStats,
  DEFAULT_ACTIVITY_RANGE,
  delta,
  fillDays,
  formatDayLong,
  formatDayRange,
  formatDayShort,
  formatDuration,
  hasActivity,
  PATTERN_MINIMUM_DAYS,
  parseActivityRange,
  plural,
  rangeDays,
  rangeEnding,
  sharePercent,
  summarize,
} from "./model";
import { useActivity } from "./use-activity";

function Shimmer({ className }: { className: string }) {
  return <span aria-hidden className={cn("animate-pulse rounded-xl bg-muted/50", className)} />;
}

function ActivityBodySkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <span className="sr-only">Loading activity</span>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((slot) => (
          <Shimmer key={slot} className="h-[124px] border" />
        ))}
      </div>
      <Shimmer className="h-80 border" />
      <div className="grid gap-3 lg:grid-cols-2">
        {[0, 1].map((slot) => (
          <Shimmer key={slot} className="h-64 border" />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {[0, 1, 2].map((slot) => (
          <Shimmer key={slot} className="h-60 border" />
        ))}
      </div>
    </div>
  );
}

function ErrorState({
  title,
  description,
  onRetry,
}: {
  title: string;
  description: string;
  onRetry: () => void;
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TriangleAlert />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function ActivityEmpty() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ChartColumn />
        </EmptyMedia>
        <EmptyTitle>Nothing in this range yet</EmptyTitle>
        <EmptyDescription>
          Captures, finished tasks and focus sessions show up here as you work. Try a wider range if
          the work was earlier.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" size="sm" asChild>
          <Link to={inboxScreen.path}>Go to Inbox</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function RangeSelector({
  range,
  onChange,
}: {
  range: ActivityRange;
  onChange: (range: ActivityRange) => void;
}) {
  return (
    <fieldset className="flex w-fit shrink-0 items-center gap-0.5 rounded-lg bg-muted/70 p-0.5">
      <legend className="sr-only">Date range</legend>
      {ACTIVITY_RANGE_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={range === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            range === option.value
              ? "bg-background text-foreground shadow-sm dark:bg-foreground/10"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

function Sparkline({ values, className }: { values: number[]; className: string }) {
  if (values.length < 2 || values.every((value) => value === 0)) {
    return <span aria-hidden className="block h-8 border-b border-border" />;
  }
  const max = Math.max(...values);
  const line = values
    .map((value, index) => `${index},${(100 - (value / max) * 100).toFixed(2)}`)
    .join(" ");

  return (
    <svg
      aria-hidden
      className={cn("block h-8 w-full", className)}
      viewBox={`0 0 ${values.length - 1} 100`}
      preserveAspectRatio="none"
    >
      <polygon
        points={`0,100 ${line} ${values.length - 1},100`}
        fill="currentColor"
        opacity={0.1}
      />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function DeltaChip({ value, period }: { value: ActivityDelta; period: string }) {
  if (value.percent === null) {
    return null;
  }
  const Icon = value.percent > 0 ? ArrowUpRight : value.percent < 0 ? ArrowDownRight : Minus;
  const change = `${value.percent > 0 ? "+" : ""}${value.percent}%`;

  return (
    <span className="flex items-center gap-1 text-[0.6875rem] text-muted-foreground">
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="tabular-nums">{change}</span>
      <span className="truncate">{`vs previous ${period}`}</span>
    </span>
  );
}

interface Tile {
  key: string;
  label: string;
  value: string;
  caption: string;
  icon: LucideIcon;
  series: number[];
  lineClass: string;
  change: ActivityDelta;
}

function StatTiles({ tiles, period }: { tiles: Tile[]; period: string }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <h2 id={headingId} className="sr-only">
        Summary
      </h2>
      {tiles.map((tile) => {
        const Icon = tile.icon;
        return (
          <div
            key={tile.key}
            className="flex flex-col gap-3 rounded-xl border bg-card/40 p-4 shadow-xs"
          >
            <div className="flex items-center gap-2">
              <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate text-xs text-muted-foreground">{tile.label}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <p className="text-2xl leading-none font-medium tracking-tight">{tile.value}</p>
              <p className="truncate text-xs text-muted-foreground">{tile.caption}</p>
            </div>
            <Sparkline values={tile.series} className={tile.lineClass} />
            <DeltaChip value={tile.change} period={period} />
          </div>
        );
      })}
    </section>
  );
}

function buildTiles(
  days: DailyStats[],
  summary: ActivitySummary,
  previous: ActivitySummary,
): Tile[] {
  return [
    {
      key: "focus",
      label: "Focus time",
      value: formatDuration(summary.focusMs),
      caption: focusPerDayCaption(summary),
      icon: Clock,
      series: days.map((row) => row.focus_ms),
      lineClass: "text-status-focus",
      change: delta(summary.focusMs, previous.focusMs),
    },
    {
      key: "finished",
      label: "Tasks finished",
      value: `${summary.tasksCompleted}`,
      caption: `of ${summary.tasksCreated} created`,
      icon: CircleCheck,
      series: days.map((row) => row.tasks_completed),
      lineClass: "text-foreground/60",
      change: delta(summary.tasksCompleted, previous.tasksCompleted),
    },
    {
      key: "processed",
      label: "Captures processed",
      value: `${summary.capturesProcessed}`,
      caption: `of ${summary.capturesCaptured} captured`,
      icon: Inbox,
      series: days.map((row) => row.captures_processed),
      lineClass: "text-foreground/60",
      change: delta(summary.capturesProcessed, previous.capturesProcessed),
    },
    {
      key: "active",
      label: "Active days",
      value: `${summary.activeDays}`,
      caption: `${sharePercent(summary.activeDays, summary.days)}% of the range`,
      icon: CalendarRange,
      series: days.map((row) => (hasActivity(row) ? 1 : 0)),
      lineClass: "text-foreground/60",
      change: delta(summary.activeDays, previous.activeDays),
    },
  ];
}

function DailyTable({
  days,
  selectedDay,
  onSelectDay,
}: {
  days: DailyStats[];
  selectedDay: string;
  onSelectDay: (day: string) => void;
}) {
  const headingId = useId();
  const active = [...days]
    .filter(hasActivity)
    .sort((left, right) => right.day.localeCompare(left.day));
  const maxFocus = active.reduce((top, row) => Math.max(top, row.focus_ms), 0);

  const columns: Array<{ key: string; label: string; valueOf: (row: DailyStats) => number }> = [
    { key: "sessions", label: "Sessions", valueOf: (row) => row.sessions },
    { key: "interruptions", label: "Interrupts", valueOf: (row) => row.interruptions },
    { key: "created", label: "Created", valueOf: (row) => row.tasks_created },
    { key: "finished", label: "Finished", valueOf: (row) => row.tasks_completed },
    { key: "dropped", label: "Cancelled", valueOf: (row) => row.tasks_dropped },
    { key: "captured", label: "Captured", valueOf: (row) => row.captures_captured },
    { key: "processed", label: "Processed", valueOf: (row) => row.captures_processed },
  ];

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border bg-card/40 p-4 shadow-xs sm:p-5"
    >
      <h2 id={headingId} className="text-[0.8125rem] font-medium">
        Every active day
      </h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-[0.8125rem]">
          <thead>
            <tr className="text-[0.6875rem] text-muted-foreground">
              <th scope="col" className="py-2 pr-3 text-left font-medium">
                Day
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Focus
              </th>
              {columns.map((column) => (
                <th key={column.key} scope="col" className="px-3 py-2 text-right font-medium">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {active.map((row) => {
              const selected = row.day === selectedDay;
              return (
                <tr
                  key={row.day}
                  className={cn(
                    "border-t transition-colors",
                    selected ? "bg-muted/60" : "hover:bg-muted/30",
                  )}
                >
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectDay(row.day)}
                      className="-mx-1 flex items-center gap-1.5 rounded-md px-1 font-medium outline-none transition-colors hover:bg-muted/70 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <span className="sr-only">{formatDayLong(row.day)}</span>
                      <span aria-hidden>{formatDayShort(row.day)}</span>
                      {row.closed ? (
                        <span
                          aria-hidden
                          title="Closed"
                          className="size-1.5 shrink-0 rounded-full bg-muted-foreground/60"
                        />
                      ) : null}
                    </button>
                  </th>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span aria-hidden className="h-1.5 w-16 shrink-0 rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-status-focus"
                          style={{
                            width: maxFocus > 0 ? `${(row.focus_ms / maxFocus) * 100}%` : "0%",
                          }}
                        />
                      </span>
                      <span className="tabular-nums">{formatDuration(row.focus_ms)}</span>
                    </span>
                  </td>
                  {columns.map((column) => {
                    const value = column.valueOf(row);
                    return (
                      <td
                        key={column.key}
                        className={cn(
                          "px-3 py-2 text-right tabular-nums",
                          value === 0 && "text-muted-foreground/50",
                        )}
                      >
                        {value}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ActivityPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const range = parseActivityRange(searchParams.get("range"));
  const workspace = useWorkspace();
  const span = rangeDays(range);
  const currentDay = workspace.data?.current_day;
  // Twice the span is read so the delta on each tile compares two windows of equal length.
  const bounds = currentDay ? rangeEnding(currentDay, span * 2) : undefined;
  const query = useActivity(bounds?.from, bounds?.to);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [metric, setMetric] = useState<ActivityChartMetric>("session");

  if (workspace.isPending) {
    return (
      <ViewTransition
        id="workspace"
        state="loading"
        className="mx-auto w-full max-w-6xl gap-4 p-4 sm:p-6"
      >
        <ActivityBodySkeleton />
      </ViewTransition>
    );
  }

  if (workspace.data === undefined) {
    return (
      <ViewTransition
        id="workspace"
        state="error"
        className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6"
      >
        <ErrorState
          title="Could not load the workspace"
          description={workspace.error?.message ?? "The workspace did not answer."}
          onRetry={() => void workspace.refetch()}
        />
      </ViewTransition>
    );
  }

  const shown = query.data;
  const window = shown ? fillDays(shown.stats, shown.from, shown.to) : ([] as DailyStats[]);
  // The window on screen is always the one the rows were fetched for, which may still be the
  // previous range while a switch is in flight.
  const shownSpan = Math.floor(window.length / 2);
  const days = window.slice(shownSpan);
  const summary = summarize(days);
  const previous = summarize(window.slice(0, shownSpan));
  const fallback = rangeEnding(workspace.data.current_day, span);
  const from = days[0]?.day ?? fallback.from;
  const to = days[days.length - 1]?.day ?? fallback.to;
  const latestActive = [...days].reverse().find(hasActivity)?.day ?? to;
  const activeSelectedDay =
    selectedDay !== null && days.some((row) => row.day === selectedDay)
      ? selectedDay
      : latestActive;
  const period = `${shownSpan} ${plural(shownSpan, "day")}`;

  const bodyPhase = query.isPending
    ? "loading"
    : query.isError
      ? "error"
      : summary.activeDays === 0
        ? "empty"
        : "ready";

  function changeRange(next: ActivityRange) {
    if (next === range) {
      return;
    }
    const params = new URLSearchParams(searchParams);
    if (next === DEFAULT_ACTIVITY_RANGE) {
      params.delete("range");
    } else {
      params.set("range", next);
    }
    setSelectedDay(null);
    setSearchParams(params, { replace: true });
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 font-heading text-lg font-medium tracking-tight">
          <CalendarRange className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {formatDayRange(from, to)}
        </h2>
        <RangeSelector range={range} onChange={changeRange} />
      </div>

      {/* The range and what the body currently is are one identity, so switching range and
          resolving from the shimmer are the same movement. */}
      <ViewTransition id={range} state={bodyPhase} className="flex-1">
        {query.isPending ? (
          <ActivityBodySkeleton />
        ) : query.isError ? (
          <ErrorState
            title="Could not load activity"
            description={query.error.message}
            onRetry={() => void query.refetch()}
          />
        ) : summary.activeDays === 0 ? (
          <ActivityEmpty />
        ) : (
          <div
            className={cn(
              "flex flex-col gap-4 transition-opacity",
              query.isPlaceholderData && "opacity-60",
            )}
          >
            <StatTiles tiles={buildTiles(days, summary, previous)} period={period} />
            <ActivityChart
              days={days}
              metric={metric}
              onMetricChange={setMetric}
              selectedDay={activeSelectedDay}
              onSelectDay={setSelectedDay}
            />
            {shownSpan >= PATTERN_MINIMUM_DAYS ? (
              <ActivityPatterns
                days={days}
                selectedDay={activeSelectedDay}
                onSelectDay={setSelectedDay}
              />
            ) : null}
            <div className="grid gap-3 lg:grid-cols-3">
              <SessionsPanel summary={summary} days={days} />
              <DaysPanel summary={summary} />
              <FlowPanel summary={summary} />
            </div>
            <DailyTable days={days} selectedDay={activeSelectedDay} onSelectDay={setSelectedDay} />
          </div>
        )}
      </ViewTransition>
    </div>
  );
}
