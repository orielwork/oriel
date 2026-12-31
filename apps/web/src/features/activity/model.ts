import type { components } from "@/api/schema";

export type DailyStats = components["schemas"]["DailyStats"];

export const ACTIVITY_RANGE_OPTIONS = [
  { value: "7d", days: 7, label: "7 days" },
  { value: "30d", days: 30, label: "30 days" },
  { value: "90d", days: 90, label: "90 days" },
] as const;

export type ActivityRange = (typeof ACTIVITY_RANGE_OPTIONS)[number]["value"];

export const DEFAULT_ACTIVITY_RANGE: ActivityRange = "30d";

export function parseActivityRange(value: string | null): ActivityRange {
  return ACTIVITY_RANGE_OPTIONS.some((option) => option.value === value)
    ? (value as ActivityRange)
    : DEFAULT_ACTIVITY_RANGE;
}

export function rangeDays(range: ActivityRange): number {
  return ACTIVITY_RANGE_OPTIONS.find((option) => option.value === range)?.days ?? 30;
}

export const PATTERN_MINIMUM_DAYS = 28;

export function shiftCalendarDate(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function rangeEnding(day: string, days: number): { from: string; to: string } {
  return { from: shiftCalendarDate(day, -(days - 1)), to: day };
}

const shortDay = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const shortDayYear = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const longDay = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

const shortWeekday = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  timeZone: "UTC",
});

const narrowWeekday = new Intl.DateTimeFormat(undefined, {
  weekday: "narrow",
  timeZone: "UTC",
});

const shortMonth = new Intl.DateTimeFormat(undefined, {
  month: "short",
  timeZone: "UTC",
});

function dateOf(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function formatDayShort(day: string): string {
  return shortDay.format(dateOf(day));
}

export function formatDayYear(day: string): string {
  return shortDayYear.format(dateOf(day));
}

export function formatDayLong(day: string): string {
  return longDay.format(dateOf(day));
}

export function formatMonth(day: string): string {
  return shortMonth.format(dateOf(day));
}

export function formatDayRange(from: string, to: string): string {
  if (from === to) {
    return formatDayShort(to);
  }
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${sameYear ? formatDayShort(from) : formatDayYear(from)} – ${sameYear ? formatDayShort(to) : formatDayYear(to)}`;
}

// 2026-01-05 is a Monday, so it anchors a week the UI always renders Monday first.
const MONDAY_ANCHOR = "2026-01-05";

export const WEEKDAY_COUNT = 7;

export function weekdayIndex(day: string): number {
  return (dateOf(day).getUTCDay() + 6) % WEEKDAY_COUNT;
}

export function weekdayLabel(index: number): string {
  return shortWeekday.format(dateOf(shiftCalendarDate(MONDAY_ANCHOR, index)));
}

export function weekdayInitial(index: number): string {
  return narrowWeekday.format(dateOf(shiftCalendarDate(MONDAY_ANCHOR, index)));
}

const MINUTE_MS = 60_000;

export function formatDuration(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe === 0) {
    return "0m";
  }
  const minutes = Math.floor(safe / MINUTE_MS);
  if (minutes < 1) {
    return "<1m";
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest}m`;
  }
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function formatCompactDuration(ms: number): string {
  const minutes = Math.max(0, ms) / MINUTE_MS;
  if (minutes < 1) {
    return "0";
  }
  if (minutes < 60) {
    return `${Math.round(minutes)}m`;
  }
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return count === 1 ? one : many;
}

export interface ActivitySummary {
  capturesCaptured: number;
  capturesProcessed: number;
  tasksCreated: number;
  tasksCompleted: number;
  tasksDropped: number;
  tasksPlanned: number;
  tasksCarried: number;
  tasksReturned: number;
  sessions: number;
  focusMs: number;
  breakMs: number;
  interruptedMs: number;
  interruptions: number;
  sessionMs: number;
  captureDays: number;
  sweptDays: number;
  closedDays: number;
  focusDays: number;
  activeDays: number;
  days: number;
}

export function hasActivity(row: DailyStats): boolean {
  return (
    row.captures_captured > 0 ||
    row.captures_processed > 0 ||
    row.tasks_created > 0 ||
    row.tasks_completed > 0 ||
    row.tasks_dropped > 0 ||
    row.sessions > 0 ||
    row.focus_ms > 0 ||
    row.break_ms > 0 ||
    row.interrupted_ms > 0 ||
    row.interruptions > 0 ||
    row.closed
  );
}

export function daysInRange(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to && days.length < 400) {
    days.push(cursor);
    cursor = shiftCalendarDate(cursor, 1);
  }
  return days;
}

export function emptyDay(day: string): DailyStats {
  return {
    day,
    captures_captured: 0,
    captures_processed: 0,
    tasks_created: 0,
    tasks_planned: null,
    tasks_completed: 0,
    tasks_dropped: 0,
    tasks_carried: null,
    tasks_returned: null,
    sessions: 0,
    focus_ms: 0,
    break_ms: 0,
    interrupted_ms: 0,
    interruptions: 0,
    swept: false,
    closed: false,
    computed_at: 0,
  };
}

export function fillDays(rows: DailyStats[], from: string, to: string): DailyStats[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return daysInRange(from, to).map((day) => byDay.get(day) ?? emptyDay(day));
}

export function summarize(rows: DailyStats[]): ActivitySummary {
  const summary: ActivitySummary = {
    capturesCaptured: 0,
    capturesProcessed: 0,
    tasksCreated: 0,
    tasksCompleted: 0,
    tasksDropped: 0,
    tasksPlanned: 0,
    tasksCarried: 0,
    tasksReturned: 0,
    sessions: 0,
    focusMs: 0,
    breakMs: 0,
    interruptedMs: 0,
    interruptions: 0,
    sessionMs: 0,
    captureDays: 0,
    sweptDays: 0,
    closedDays: 0,
    focusDays: 0,
    activeDays: 0,
    days: rows.length,
  };

  for (const row of rows) {
    summary.capturesCaptured += row.captures_captured;
    summary.capturesProcessed += row.captures_processed;
    summary.tasksCreated += row.tasks_created;
    summary.tasksCompleted += row.tasks_completed;
    summary.tasksDropped += row.tasks_dropped;
    summary.tasksPlanned += row.tasks_planned ?? 0;
    summary.tasksCarried += row.tasks_carried ?? 0;
    summary.tasksReturned += row.tasks_returned ?? 0;
    summary.sessions += row.sessions;
    summary.focusMs += row.focus_ms;
    summary.breakMs += row.break_ms;
    summary.interruptedMs += row.interrupted_ms;
    summary.interruptions += row.interruptions;
    if (row.captures_captured > 0) {
      summary.captureDays += 1;
    }
    if (row.swept) {
      summary.sweptDays += 1;
    }
    if (row.closed) {
      summary.closedDays += 1;
    }
    if (row.focus_ms > 0) {
      summary.focusDays += 1;
    }
    if (hasActivity(row)) {
      summary.activeDays += 1;
    }
  }

  summary.sessionMs = summary.focusMs + summary.breakMs + summary.interruptedMs;
  return summary;
}

export function averageFocusMs(summary: ActivitySummary): number {
  return summary.sessions === 0 ? 0 : Math.round(summary.focusMs / summary.sessions);
}

export function focusPerActiveDayMs(summary: ActivitySummary): number {
  return summary.focusDays === 0 ? 0 : Math.round(summary.focusMs / summary.focusDays);
}

export function sharePercent(value: number, total: number): number {
  return total <= 0 ? 0 : Math.round((value / total) * 100);
}

export function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const low = sorted[middle - 1] ?? 0;
  const high = sorted[middle] ?? 0;
  return sorted.length % 2 === 0 ? Math.round((low + high) / 2) : high;
}

export function typicalFocusMs(rows: DailyStats[]): number {
  return median(rows.filter((row) => row.focus_ms > 0).map((row) => row.focus_ms));
}

export function peakDay(
  rows: DailyStats[],
  measure: (row: DailyStats) => number,
): { day: string; value: number } | null {
  let best: { day: string; value: number } | null = null;
  for (const row of rows) {
    const value = measure(row);
    if (value > 0 && (best === null || value >= best.value)) {
      best = { day: row.day, value };
    }
  }
  return best;
}

export interface ActivityDelta {
  current: number;
  previous: number;
  percent: number | null;
}

export function delta(current: number, previous: number): ActivityDelta {
  return {
    current,
    previous,
    percent: previous === 0 ? null : Math.round(((current - previous) / previous) * 100),
  };
}

export interface WeekdayStat {
  index: number;
  label: string;
  initial: string;
  days: number;
  focusDays: number;
  focusMs: number;
  sessions: number;
  tasksCompleted: number;
  capturesCaptured: number;
  capturesProcessed: number;
}

export function weekdayStats(rows: DailyStats[]): WeekdayStat[] {
  const stats: WeekdayStat[] = Array.from({ length: WEEKDAY_COUNT }, (_unused, index) => ({
    index,
    label: weekdayLabel(index),
    initial: weekdayInitial(index),
    days: 0,
    focusDays: 0,
    focusMs: 0,
    sessions: 0,
    tasksCompleted: 0,
    capturesCaptured: 0,
    capturesProcessed: 0,
  }));

  for (const row of rows) {
    const stat = stats[weekdayIndex(row.day)];
    if (stat === undefined) {
      continue;
    }
    stat.days += 1;
    stat.focusMs += row.focus_ms;
    stat.sessions += row.sessions;
    stat.tasksCompleted += row.tasks_completed;
    stat.capturesCaptured += row.captures_captured;
    stat.capturesProcessed += row.captures_processed;
    if (row.focus_ms > 0) {
      stat.focusDays += 1;
    }
  }

  return stats;
}

export function weekdayAverageFocusMs(stat: WeekdayStat): number {
  return stat.days === 0 ? 0 : Math.round(stat.focusMs / stat.days);
}

export interface HeatmapCell {
  day: string;
  row: DailyStats | null;
}

export type HeatmapWeek = HeatmapCell[];

export function heatmapWeeks(rows: DailyStats[]): HeatmapWeek[] {
  const first = rows[0];
  if (first === undefined) {
    return [];
  }
  const weeks: HeatmapWeek[] = [];
  const lead = weekdayIndex(first.day);
  let week: HeatmapWeek = Array.from({ length: lead }, (_unused, offset) => ({
    day: shiftCalendarDate(first.day, offset - lead),
    row: null,
  }));

  for (const row of rows) {
    week.push({ day: row.day, row });
    if (week.length === WEEKDAY_COUNT) {
      weeks.push(week);
      week = [];
    }
  }

  if (week.length > 0) {
    const filled = week.length;
    const lastDay = week[filled - 1]?.day;
    if (lastDay !== undefined) {
      for (let offset = 1; offset <= WEEKDAY_COUNT - filled; offset += 1) {
        week.push({ day: shiftCalendarDate(lastDay, offset), row: null });
      }
    }
    weeks.push(week);
  }

  return weeks;
}

export const HEAT_LEVELS = 4;

export function heatLevel(value: number, max: number): number {
  if (value <= 0 || max <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil((value / max) * HEAT_LEVELS));
}

export interface ActivityRate {
  key: string;
  label: string;
  part: number;
  whole: number;
  caption: string;
}

export function rates(summary: ActivitySummary): ActivityRate[] {
  const of = (part: number) => `${part} of ${summary.days}`;
  return [
    {
      key: "capture-days",
      label: "A capture",
      part: summary.captureDays,
      whole: summary.days,
      caption: of(summary.captureDays),
    },
    {
      key: "processed-days",
      label: "Processing",
      part: summary.sweptDays,
      whole: summary.days,
      caption: of(summary.sweptDays),
    },
    {
      key: "focus-days",
      label: "A session",
      part: summary.focusDays,
      whole: summary.days,
      caption: of(summary.focusDays),
    },
    {
      key: "closed-days",
      label: "A close",
      part: summary.closedDays,
      whole: summary.days,
      caption: of(summary.closedDays),
    },
  ];
}

export interface FlowBar {
  key: string;
  label: string;
  value: number;
  tone: "strong" | "soft" | "faint";
}

export interface FlowGroup {
  key: string;
  label: string;
  caption: string;
  bars: FlowBar[];
}

export function flowGroups(summary: ActivitySummary): FlowGroup[] {
  const capturesNet = summary.capturesCaptured - summary.capturesProcessed;
  const groups: FlowGroup[] = [
    {
      key: "captures",
      label: "Captures",
      caption:
        capturesNet === 0
          ? "In and out balanced"
          : capturesNet > 0
            ? `${capturesNet} more in than out`
            : `${Math.abs(capturesNet)} more out than in`,
      bars: [
        { key: "captured", label: "Captured", value: summary.capturesCaptured, tone: "soft" },
        { key: "processed", label: "Processed", value: summary.capturesProcessed, tone: "strong" },
      ],
    },
    {
      key: "tasks",
      label: "Tasks",
      caption: `${summary.tasksCompleted} finished of ${summary.tasksCreated} created`,
      bars: [
        { key: "created", label: "Created", value: summary.tasksCreated, tone: "soft" },
        { key: "completed", label: "Finished", value: summary.tasksCompleted, tone: "strong" },
        { key: "dropped", label: "Cancelled", value: summary.tasksDropped, tone: "faint" },
      ],
    },
  ];

  if (summary.tasksCarried > 0 || summary.tasksReturned > 0) {
    groups.push({
      key: "moved",
      label: "Moved between days",
      caption: "Tasks a close carried forward or returned to the backlog",
      bars: [
        { key: "carried", label: "Carried", value: summary.tasksCarried, tone: "soft" },
        { key: "returned", label: "Returned", value: summary.tasksReturned, tone: "faint" },
      ],
    });
  }

  return groups;
}
