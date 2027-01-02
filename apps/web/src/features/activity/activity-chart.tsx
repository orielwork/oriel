import { type KeyboardEvent as ReactKeyboardEvent, useId, useRef, useState } from "react";
import { useOnScreen } from "@/hooks/use-on-screen";
import { cn } from "@/lib/utils";
import {
  type DailyStats,
  formatCompactDuration,
  formatDayLong,
  formatDayShort,
  formatDuration,
} from "./model";

export const ACTIVITY_CHART_METRICS = ["session", "tasks", "captures"] as const;

export type ActivityChartMetric = (typeof ACTIVITY_CHART_METRICS)[number];

interface Series {
  key: string;
  label: string;
  barClass: string;
  swatchClass: string;
  valueOf: (row: DailyStats) => number;
}

interface MetricConfig {
  label: string;
  stack: Series[];
  overlay?: Series & { lineClass: string };
  axis: (value: number) => string;
  format: (value: number) => string;
}

const METRICS: Record<ActivityChartMetric, MetricConfig> = {
  session: {
    label: "Session time",
    stack: [
      {
        key: "focus",
        label: "Focus",
        barClass: "bg-status-focus",
        swatchClass: "bg-status-focus",
        valueOf: (row) => row.focus_ms,
      },
      {
        key: "break",
        label: "Break",
        barClass: "bg-status-break",
        swatchClass: "bg-status-break",
        valueOf: (row) => row.break_ms,
      },
      {
        key: "interrupted",
        label: "Interrupted",
        barClass: "bg-status-interrupted",
        swatchClass: "bg-status-interrupted",
        valueOf: (row) => row.interrupted_ms,
      },
    ],
    axis: formatCompactDuration,
    format: formatDuration,
  },
  tasks: {
    label: "Tasks",
    stack: [
      {
        key: "completed",
        label: "Finished",
        barClass: "bg-foreground/75",
        swatchClass: "bg-primary-foreground/80",
        valueOf: (row) => row.tasks_completed,
      },
      {
        key: "dropped",
        label: "Cancelled",
        barClass: "bg-foreground/30",
        swatchClass: "bg-primary-foreground/40",
        valueOf: (row) => row.tasks_dropped,
      },
    ],
    overlay: {
      key: "created",
      label: "Created",
      barClass: "",
      swatchClass: "bg-primary-foreground/60",
      lineClass: "text-muted-foreground",
      valueOf: (row) => row.tasks_created,
    },
    axis: (value) => `${value}`,
    format: (value) => `${value}`,
  },
  captures: {
    label: "Captures",
    stack: [
      {
        key: "processed",
        label: "Processed",
        barClass: "bg-foreground/75",
        swatchClass: "bg-primary-foreground/80",
        valueOf: (row) => row.captures_processed,
      },
    ],
    overlay: {
      key: "captured",
      label: "Captured",
      barClass: "",
      swatchClass: "bg-primary-foreground/60",
      lineClass: "text-muted-foreground",
      valueOf: (row) => row.captures_captured,
    },
    axis: (value) => `${value}`,
    format: (value) => `${value}`,
  },
};

function stackTotal(config: MetricConfig, row: DailyStats): number {
  return config.stack.reduce((total, series) => total + series.valueOf(row), 0);
}

function describeDay(config: MetricConfig, row: DailyStats): string {
  const parts = [...config.stack, ...(config.overlay ? [config.overlay] : [])]
    .map((series) => ({ label: series.label, value: series.valueOf(row) }))
    .filter((part) => part.value > 0)
    .map((part) => `${part.label} ${config.format(part.value)}`);
  return parts.length === 0 ? "nothing recorded" : parts.join(", ");
}

function MetricToggle({
  metric,
  onChange,
}: {
  metric: ActivityChartMetric;
  onChange: (metric: ActivityChartMetric) => void;
}) {
  return (
    <fieldset className="flex w-fit shrink-0 items-center gap-0.5 rounded-lg bg-muted/80 p-0.5">
      <legend className="sr-only">Chart metric</legend>
      {ACTIVITY_CHART_METRICS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={metric === option}
          onClick={() => onChange(option)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            metric === option
              ? "bg-background text-foreground shadow-sm dark:bg-foreground/10"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {METRICS[option].label}
        </button>
      ))}
    </fieldset>
  );
}

function Legend({ config }: { config: MetricConfig }) {
  if (config.stack.length + (config.overlay ? 1 : 0) < 2) {
    return null;
  }
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {config.stack.map((series) => (
        <li
          key={series.key}
          className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground"
        >
          <span aria-hidden className={cn("size-2 rounded-[2px]", series.barClass)} />
          {series.label}
        </li>
      ))}
      {config.overlay ? (
        <li className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
          <span aria-hidden className="h-0.5 w-3 rounded-full bg-muted-foreground" />
          {config.overlay.label}
        </li>
      ) : null}
    </ul>
  );
}

// Drawn rather than revealed: the stroke is its own length of dash, pulled on from one end, which
// is how a line over a set of bars reads as being traced across them.
function OverlayLine({
  days,
  config,
  scaleMax,
  drawn,
}: {
  days: DailyStats[];
  config: MetricConfig;
  scaleMax: number;
  drawn: boolean;
}) {
  const overlay = config.overlay;
  if (overlay === undefined || days.length < 2) {
    return null;
  }
  const points = days
    .map((row, index) => {
      const y = 100 - (overlay.valueOf(row) / scaleMax) * 100;
      return `${index + 0.5},${y.toFixed(2)}`;
    })
    .join(" ");

  return (
    <svg
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 size-full", overlay.lineClass)}
      viewBox={`0 0 ${days.length} 100`}
      preserveAspectRatio="none"
    >
      {/* `pathLength` normalises the stroke to 100 whatever the range is, so one dash length
          covers it and one offset hides it, with no need to measure the real path. */}
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        pathLength={100}
        strokeDasharray={100}
        strokeDashoffset={drawn ? 0 : 100}
        className="transition-[stroke-dashoffset] duration-700 ease-out"
      />
    </svg>
  );
}

function ChartTooltip({
  days,
  index,
  config,
}: {
  days: DailyStats[];
  index: number;
  config: MetricConfig;
}) {
  const row = days[index];
  if (row === undefined) {
    return null;
  }
  const entries = [...config.stack, ...(config.overlay ? [config.overlay] : [])].filter(
    (series) => series.valueOf(row) > 0,
  );
  const left = ((index + 0.5) / days.length) * 100;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-1 z-10 w-max max-w-48 -translate-x-1/2 rounded-lg bg-primary px-2 py-1.5 text-primary-foreground shadow-md"
      style={{ left: `clamp(3.5rem, ${left}%, calc(100% - 3.5rem))` }}
    >
      <p className="text-[0.6875rem] font-medium">{formatDayLong(row.day)}</p>
      {entries.length === 0 ? (
        <p className="text-[0.6875rem] opacity-70">Nothing recorded</p>
      ) : (
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {entries.map((series) => (
            <li key={series.key} className="flex items-center gap-2 text-[0.6875rem]">
              <span
                aria-hidden
                className={cn("size-1.5 shrink-0 rounded-full", series.swatchClass)}
              />
              <span className="opacity-70">{series.label}</span>
              <span className="ml-auto font-medium tabular-nums">
                {config.format(series.valueOf(row))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DayDetail({ row }: { row: DailyStats }) {
  const stats: Array<{ label: string; value: string }> = [
    { label: "Focus", value: formatDuration(row.focus_ms) },
    { label: "Sessions", value: `${row.sessions}` },
    { label: "Finished", value: `${row.tasks_completed}` },
    { label: "Created", value: `${row.tasks_created}` },
    { label: "Captured", value: `${row.captures_captured}` },
    { label: "Processed", value: `${row.captures_processed}` },
    { label: "Interruptions", value: `${row.interruptions}` },
  ];

  return (
    <div className="mt-5 flex flex-col gap-3 border-t pt-4 lg:flex-row lg:items-center lg:justify-between">
      <h3 className="flex shrink-0 flex-wrap items-center gap-2 text-[0.8125rem] font-medium">
        {formatDayLong(row.day)}
        {row.closed ? (
          <span className="rounded-md border px-1.5 py-0.5 text-[0.625rem] font-normal text-muted-foreground">
            Closed
          </span>
        ) : null}
      </h3>
      <dl className="flex flex-wrap gap-x-5 gap-y-2">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col gap-0.5">
            <dt className="text-[0.6875rem] text-muted-foreground">{stat.label}</dt>
            <dd className="text-[0.8125rem] font-medium tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

interface ActivityChartProps {
  days: DailyStats[];
  metric: ActivityChartMetric;
  onMetricChange: (metric: ActivityChartMetric) => void;
  selectedDay: string;
  onSelectDay: (day: string) => void;
}

export function ActivityChart({
  days,
  metric,
  onMetricChange,
  selectedDay,
  onSelectDay,
}: ActivityChartProps) {
  const config = METRICS[metric];
  const headingId = useId();
  const barRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [hovered, setHovered] = useState<number | null>(null);
  // The bars grow out of the baseline once the card has arrived, left to right, which is the order
  // the days are read in. Switching metric keeps them standing: the chart is already on screen,
  // and only the heights are news.
  const [card, drawn] = useOnScreen<HTMLElement>();
  const selectedRow = days.find((row) => row.day === selectedDay) ?? days[days.length - 1];

  if (selectedRow === undefined) {
    return null;
  }

  const maxValue = days.reduce((max, row) => {
    const overlayValue = config.overlay?.valueOf(row) ?? 0;
    return Math.max(max, stackTotal(config, row), overlayValue);
  }, 0);
  const scaleMax = Math.max(1, maxValue);
  const midValue = Math.round(maxValue / 2);
  const showMid = maxValue > 0 && midValue > 0 && midValue !== maxValue;

  function moveTo(index: number) {
    const next = Math.max(0, Math.min(days.length - 1, index));
    const row = days[next];
    if (row === undefined) {
      return;
    }
    onSelectDay(row.day);
    barRefs.current[next]?.focus();
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const moves: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: days.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    moveTo(next);
  }

  const middleDay = days[Math.floor((days.length - 1) / 2)];

  return (
    <section
      ref={card}
      aria-labelledby={headingId}
      className="rounded-xl border bg-card/40 p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <h2 id={headingId} className="text-[0.8125rem] font-medium">
            Day by day
          </h2>
          <Legend config={config} />
        </div>
        <MetricToggle metric={metric} onChange={onMetricChange} />
      </div>

      <div className="mt-5">
        <div className="flex gap-2">
          <div
            aria-hidden
            className="flex h-44 w-9 shrink-0 flex-col justify-between text-right text-[0.625rem] tabular-nums text-muted-foreground"
          >
            <span>{config.axis(maxValue)}</span>
            <span>{showMid ? config.axis(midValue) : ""}</span>
            <span>0</span>
          </div>
          <div className="relative h-44 min-w-0 flex-1">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 flex flex-col justify-between"
            >
              <div className="border-t border-border/70" />
              <div className="border-t border-border/70" />
              <div className="border-t border-border" />
            </div>
            <fieldset className="relative flex h-full min-w-0 items-stretch gap-[2px]">
              <legend className="sr-only">{config.label} by day</legend>
              {days.map((row, index) => {
                const total = stackTotal(config, row);
                const selected = row.day === selectedRow.day;
                return (
                  <button
                    key={row.day}
                    ref={(node) => {
                      barRefs.current[index] = node;
                    }}
                    type="button"
                    aria-label={`${formatDayLong(row.day)}: ${describeDay(config, row)}`}
                    aria-pressed={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onSelectDay(row.day)}
                    onFocus={() => {
                      onSelectDay(row.day);
                      setHovered(index);
                    }}
                    onPointerEnter={() => setHovered(index)}
                    onPointerLeave={() => setHovered(null)}
                    onBlur={() => setHovered(null)}
                    onKeyDown={(event) => handleKeyDown(event, index)}
                    className={cn(
                      "group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60",
                      selected ? "bg-muted/70" : "hover:bg-muted/40",
                    )}
                  >
                    <span
                      aria-hidden
                      className="flex w-full max-w-[20px] flex-col-reverse gap-[2px] transition-[height] duration-500 ease-out"
                      style={{
                        height: drawn && total > 0 ? "100%" : "0%",
                        // The sweep is bounded rather than per-day, so a year reads at the same
                        // pace as a fortnight instead of taking a day's delay times three hundred.
                        transitionDelay: `${(index / Math.max(1, days.length - 1)) * 240}ms`,
                      }}
                    >
                      {config.stack
                        .map((series) => ({ series, value: series.valueOf(row) }))
                        .filter((segment) => segment.value > 0)
                        .map((segment, position, present) => (
                          <span
                            key={segment.series.key}
                            className={cn(
                              "block w-full shrink-0 transition-[height] duration-150",
                              position === present.length - 1 ? "rounded-t-[3px]" : "",
                              segment.series.barClass,
                              selected ? "opacity-100" : "opacity-85",
                            )}
                            style={{
                              height: `${Math.max(2, (segment.value / scaleMax) * 100)}%`,
                            }}
                          />
                        ))}
                    </span>
                    {total <= 0 ? (
                      <span aria-hidden className="absolute bottom-0 h-px w-full bg-border" />
                    ) : null}
                  </button>
                );
              })}
            </fieldset>
            <OverlayLine days={days} config={config} scaleMax={scaleMax} drawn={drawn} />
            {hovered !== null ? <ChartTooltip days={days} index={hovered} config={config} /> : null}
          </div>
        </div>
        <div
          aria-hidden
          className="mt-1.5 ml-11 flex justify-between text-[0.625rem] text-muted-foreground"
        >
          <span>{formatDayShort(days[0]?.day ?? selectedRow.day)}</span>
          <span>{middleDay ? formatDayShort(middleDay.day) : ""}</span>
          <span>{formatDayShort(days[days.length - 1]?.day ?? selectedRow.day)}</span>
        </div>
      </div>

      <DayDetail row={selectedRow} />
    </section>
  );
}
