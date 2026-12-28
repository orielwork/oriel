import { type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";
import {
  type ActivitySummary,
  averageFocusMs,
  type DailyStats,
  flowGroups,
  focusPerActiveDayMs,
  formatDuration,
  plural,
  rates,
  sharePercent,
  typicalFocusMs,
} from "./model";

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-xl border bg-card/40 p-4 shadow-xs"
    >
      <h2 id={headingId} className="text-[13px] font-medium">
        {title}
      </h2>
      {children}
    </section>
  );
}

const DONUT_RADIUS = 15.915;
const DONUT_GAP = 1.2;

function SessionDonut({ summary }: { summary: ActivitySummary }) {
  const segments = [
    { key: "focus", label: "Focus", value: summary.focusMs, color: "var(--status-focus)" },
    { key: "break", label: "Break", value: summary.breakMs, color: "var(--status-break)" },
    {
      key: "interrupted",
      label: "Interrupted",
      value: summary.interruptedMs,
      color: "var(--status-interrupted)",
    },
  ];
  const visible = segments.filter((segment) => segment.value > 0);
  const total = summary.sessionMs;
  const gap = visible.length > 1 ? DONUT_GAP : 0;
  let offset = 0;

  const label = `Session time: ${segments
    .map((segment) => `${segment.label} ${formatDuration(segment.value)}`)
    .join(", ")}`;

  return (
    <div className="flex items-center gap-4">
      <div className="relative size-28 shrink-0">
        <svg viewBox="0 0 42 42" className="size-full" role="img" aria-label={label}>
          <circle
            cx="21"
            cy="21"
            r={DONUT_RADIUS}
            fill="none"
            stroke="var(--muted)"
            strokeWidth="5"
          />
          <g transform="rotate(-90 21 21)">
            {visible.map((segment) => {
              const percent = (segment.value / total) * 100;
              const dashOffset = -offset;
              offset += percent;
              return (
                <circle
                  key={segment.key}
                  cx="21"
                  cy="21"
                  r={DONUT_RADIUS}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth="5"
                  pathLength={100}
                  strokeDasharray={`${Math.max(0.5, percent - gap)} ${100 - Math.max(0.5, percent - gap)}`}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
          </g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl leading-none font-medium">
            {sharePercent(summary.focusMs, total)}%
          </span>
          <span className="mt-1 text-[10px] text-muted-foreground">focus</span>
        </div>
      </div>
      <ul className="flex min-w-0 flex-1 flex-col gap-2">
        {segments.map((segment) => (
          <li key={segment.key} className="flex items-center gap-2 text-[13px]">
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-[2px]"
              style={{ backgroundColor: segment.color }}
            />
            <span className="min-w-0 truncate text-muted-foreground">{segment.label}</span>
            <span className="ml-auto font-medium tabular-nums">
              {formatDuration(segment.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FigureRow({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-3">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-0.5">
          <dt className="text-[11px] text-muted-foreground">{item.label}</dt>
          <dd className="text-[13px] font-medium tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SessionsPanel({ summary, days }: { summary: ActivitySummary; days: DailyStats[] }) {
  return (
    <Panel title="Sessions">
      {summary.sessionMs === 0 ? (
        <p className="text-xs text-muted-foreground">No sessions in this range.</p>
      ) : (
        <>
          <SessionDonut summary={summary} />
          <FigureRow
            items={[
              { label: "Sessions", value: `${summary.sessions}` },
              { label: "Average session", value: formatDuration(averageFocusMs(summary)) },
              { label: "Typical focus day", value: formatDuration(typicalFocusMs(days)) },
              {
                label: "Interruptions",
                value:
                  summary.sessions === 0
                    ? "0"
                    : `${summary.interruptions} · ${(summary.interruptions / summary.sessions).toFixed(1)} a session`,
              },
            ]}
          />
        </>
      )}
    </Panel>
  );
}

export function DaysPanel({ summary }: { summary: ActivitySummary }) {
  return (
    <Panel title="Days that included">
      <dl className="flex flex-col gap-3">
        {rates(summary).map((rate) => {
          const percent = sharePercent(rate.part, rate.whole);
          return (
            <div key={rate.key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[13px]">{rate.label}</dt>
                <dd className="shrink-0 text-[13px] font-medium tabular-nums">{percent}%</dd>
              </div>
              <div className="flex items-center gap-2.5">
                <span aria-hidden className="h-1.5 min-w-0 flex-1 rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-foreground/70 transition-[width] duration-300"
                    style={{ width: `${percent}%` }}
                  />
                </span>
                <span className="w-16 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">
                  {rate.caption}
                </span>
              </div>
            </div>
          );
        })}
      </dl>
    </Panel>
  );
}

const FLOW_TONES = {
  strong: "bg-foreground/75",
  soft: "bg-foreground/40",
  faint: "bg-foreground/20",
} as const;

export function FlowPanel({ summary }: { summary: ActivitySummary }) {
  const groups = flowGroups(summary);

  return (
    <Panel title="Captures and tasks">
      <div className="flex flex-col gap-4">
        {groups.map((group) => {
          const max = group.bars.reduce((top, bar) => Math.max(top, bar.value), 0);
          return (
            <div key={group.key} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h3 className="text-[11px] font-medium text-muted-foreground">{group.label}</h3>
                <p className="text-[11px] text-muted-foreground">{group.caption}</p>
              </div>
              <dl className="flex flex-col gap-1.5">
                {group.bars.map((bar) => (
                  <div key={bar.key} className="flex items-center gap-2.5">
                    <dt className="w-16 shrink-0 text-[11px] text-muted-foreground">{bar.label}</dt>
                    <dd className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span aria-hidden className="h-2 min-w-0 flex-1">
                        <span
                          className={cn(
                            "block h-full rounded-r-[3px] transition-[width] duration-300",
                            FLOW_TONES[bar.tone],
                          )}
                          style={{ width: max > 0 ? `${(bar.value / max) * 100}%` : "0%" }}
                        />
                      </span>
                      <span className="w-7 shrink-0 text-right text-[13px] font-medium tabular-nums">
                        {bar.value}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function focusPerDayCaption(summary: ActivitySummary): string {
  const perDay = focusPerActiveDayMs(summary);
  return perDay === 0
    ? "No sessions yet"
    : `${formatDuration(perDay)} on the ${summary.focusDays} ${plural(summary.focusDays, "day")} with a session`;
}
