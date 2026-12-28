import { describe, expect, it } from "vitest";
import {
  averageFocusMs,
  type DailyStats,
  DEFAULT_ACTIVITY_RANGE,
  daysInRange,
  delta,
  fillDays,
  flowGroups,
  focusPerActiveDayMs,
  formatCompactDuration,
  formatDayRange,
  formatDuration,
  hasActivity,
  heatLevel,
  heatmapWeeks,
  median,
  parseActivityRange,
  peakDay,
  plural,
  rangeDays,
  rangeEnding,
  rates,
  sharePercent,
  summarize,
  typicalFocusMs,
  weekdayAverageFocusMs,
  weekdayIndex,
  weekdayStats,
} from "./model";

function day(overrides: Partial<DailyStats> & { day: string }): DailyStats {
  return {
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
    ...overrides,
  };
}

const MINUTE = 60_000;

describe("activity model", () => {
  it("parses ranges and reads a preset as inclusive calendar days", () => {
    expect(parseActivityRange(null)).toBe(DEFAULT_ACTIVITY_RANGE);
    expect(parseActivityRange("90d")).toBe("90d");
    expect(parseActivityRange("all")).toBe(DEFAULT_ACTIVITY_RANGE);
    expect(rangeDays("7d")).toBe(7);
    expect(rangeEnding("2026-12-19", 7)).toEqual({ from: "2026-12-13", to: "2026-12-19" });
    expect(daysInRange("2026-12-17", "2026-12-19")).toEqual([
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
    ]);
  });

  it("formats durations and date ranges without losing short work", () => {
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(30_000)).toBe("<1m");
    expect(formatDuration(45 * MINUTE)).toBe("45m");
    expect(formatDuration(60 * MINUTE)).toBe("1h");
    expect(formatDuration(80 * MINUTE)).toBe("1h 20m");
    expect(formatCompactDuration(30 * MINUTE)).toBe("30m");
    expect(formatCompactDuration(90 * MINUTE)).toBe("1.5h");
    expect(formatDayRange("2026-12-13", "2026-12-19")).not.toMatch(/—/);
    expect(formatDayRange("2026-12-20", "2027-01-05")).toContain("2026");
    expect(formatDayRange("2026-12-20", "2027-01-05")).toContain("2027");
    expect(plural(1, "session")).toBe("session");
    expect(plural(2, "session")).toBe("sessions");
  });

  it("pads missing days and sums the breakdown", () => {
    const rows = fillDays(
      [
        day({
          day: "2026-12-19",
          captures_captured: 2,
          captures_processed: 1,
          tasks_created: 3,
          tasks_planned: 4,
          tasks_completed: 2,
          tasks_dropped: 1,
          tasks_carried: 1,
          tasks_returned: 2,
          sessions: 2,
          focus_ms: 60 * MINUTE,
          break_ms: 20 * MINUTE,
          interrupted_ms: 5 * MINUTE,
          interruptions: 1,
          swept: true,
          closed: true,
        }),
      ],
      "2026-12-17",
      "2026-12-19",
    );

    expect(rows.map((row) => row.day)).toEqual(["2026-12-17", "2026-12-18", "2026-12-19"]);
    expect(rows.filter(hasActivity)).toHaveLength(1);
    expect(hasActivity(rows[0] as DailyStats)).toBe(false);

    const summary = summarize(rows);
    expect(summary).toMatchObject({
      capturesCaptured: 2,
      capturesProcessed: 1,
      tasksCreated: 3,
      tasksCompleted: 2,
      tasksDropped: 1,
      tasksCarried: 1,
      tasksReturned: 2,
      sessions: 2,
      focusMs: 60 * MINUTE,
      sessionMs: 85 * MINUTE,
      activeDays: 1,
      captureDays: 1,
      sweptDays: 1,
      closedDays: 1,
      focusDays: 1,
      days: 3,
    });
    expect(averageFocusMs(summary)).toBe(30 * MINUTE);
    expect(focusPerActiveDayMs(summary)).toBe(60 * MINUTE);
    expect(sharePercent(summary.focusMs, summary.sessionMs)).toBe(71);
    expect(sharePercent(0, 0)).toBe(0);
  });

  it("compares a window against the one before it, and says nothing when there is no baseline", () => {
    expect(delta(12, 10)).toEqual({ current: 12, previous: 10, percent: 20 });
    expect(delta(5, 10)).toEqual({ current: 5, previous: 10, percent: -50 });
    expect(delta(7, 0)).toEqual({ current: 7, previous: 0, percent: null });
    expect(delta(0, 0).percent).toBeNull();
  });

  it("reads a weekday rhythm with Monday first, averaged over every such day in range", () => {
    expect(weekdayIndex("2026-12-14")).toBe(0);
    expect(weekdayIndex("2026-12-20")).toBe(6);

    const rows = [
      day({ day: "2026-12-14", focus_ms: 60 * MINUTE, sessions: 1 }),
      day({ day: "2026-12-15" }),
      day({ day: "2026-12-21", focus_ms: 30 * MINUTE, sessions: 1 }),
    ];
    const stats = weekdayStats(rows);

    expect(stats).toHaveLength(7);
    expect(stats[0]).toMatchObject({ index: 0, days: 2, focusDays: 2, focusMs: 90 * MINUTE });
    expect(weekdayAverageFocusMs(stats[0] as never)).toBe(45 * MINUTE);
    expect(stats[1]).toMatchObject({ index: 1, days: 1, focusDays: 0, focusMs: 0 });
    expect(weekdayAverageFocusMs(stats[2] as never)).toBe(0);
  });

  it("lays the calendar out in Monday-first weeks, padding both ends outside the range", () => {
    // 2026-12-16 is a Wednesday, so the first week carries two leading pad cells.
    const rows = fillDays([], "2026-12-16", "2026-12-22");
    const weeks = heatmapWeeks(rows);

    expect(weeks).toHaveLength(2);
    expect(weeks[0]?.map((cell) => cell.row === null)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(weeks[0]?.[2]?.day).toBe("2026-12-16");
    expect(weeks[1]?.[0]?.day).toBe("2026-12-21");
    expect(weeks[1]?.slice(2).every((cell) => cell.row === null)).toBe(true);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it("buckets heat into four levels and keeps any real value off the empty step", () => {
    expect(heatLevel(0, 100)).toBe(0);
    expect(heatLevel(1, 100)).toBe(1);
    expect(heatLevel(25, 100)).toBe(1);
    expect(heatLevel(26, 100)).toBe(2);
    expect(heatLevel(100, 100)).toBe(4);
    expect(heatLevel(5, 0)).toBe(0);
  });

  it("finds the latest peak day and the typical focus day", () => {
    const rows = [
      day({ day: "2026-12-17", focus_ms: 60 * MINUTE }),
      day({ day: "2026-12-18", focus_ms: 60 * MINUTE }),
      day({ day: "2026-12-19", focus_ms: 20 * MINUTE, tasks_completed: 3 }),
    ];

    expect(peakDay(rows, (row) => row.focus_ms)).toEqual({
      day: "2026-12-18",
      value: 60 * MINUTE,
    });
    expect(peakDay(rows, (row) => row.tasks_dropped)).toBeNull();
    expect(median([])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(3);
    // Days without a session are left out, so one quiet week does not halve the typical day.
    expect(typicalFocusMs([...rows, day({ day: "2026-12-20" })])).toBe(60 * MINUTE);
  });

  it("reports each ritual as a share of the days in range", () => {
    const summary = summarize([
      day({ day: "2026-12-18", captures_captured: 1, swept: true }),
      day({ day: "2026-12-19", focus_ms: 10 * MINUTE, closed: true }),
    ]);

    expect(rates(summary).map((rate) => [rate.label, rate.part, rate.whole, rate.caption])).toEqual(
      [
        ["A capture", 1, 2, "1 of 2"],
        ["Processing", 1, 2, "1 of 2"],
        ["A session", 1, 2, "1 of 2"],
        ["A close", 1, 2, "1 of 2"],
      ],
    );
  });

  it("states whether the inbox filled or drained, and hides the moved group when nothing moved", () => {
    const filling = flowGroups(
      summarize([day({ day: "2026-12-19", captures_captured: 5, captures_processed: 2 })]),
    );
    expect(filling.map((group) => group.key)).toEqual(["captures", "tasks"]);
    expect(filling[0]?.caption).toBe("3 more in than out");

    const draining = flowGroups(
      summarize([day({ day: "2026-12-19", captures_captured: 1, captures_processed: 4 })]),
    );
    expect(draining[0]?.caption).toBe("3 more out than in");

    const moved = flowGroups(
      summarize([day({ day: "2026-12-19", tasks_carried: 2, tasks_returned: 1 })]),
    );
    expect(moved.map((group) => group.key)).toEqual(["captures", "tasks", "moved"]);
  });
});
