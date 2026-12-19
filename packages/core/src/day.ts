export const DAY_MS = 86_400_000;

/** A date in the workspace's own day, `YYYY-MM-DD`. */
export type CalendarDate = string;

export interface DaySettings {
  timeZone: string;
  dayStartHour: number;
}

interface CivilTime {
  year: number;
  month: number;
  day: number;
  hour: number;
}

function civilTime(at: number, timeZone: string): CivilTime {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    // h23 rather than hour12: false, which reports midnight as hour 24.
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
  }).formatToParts(at);

  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
  };
}

function format(year: number, month: number, day: number): CalendarDate {
  const pad = (part: number, width: number) => String(part).padStart(width, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function midnightUtc(date: CalendarDate): number {
  return Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  const shifted = new Date(midnightUtc(date) + days * DAY_MS);
  return format(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return (midnightUtc(to) - midnightUtc(from)) / DAY_MS;
}

/**
 * The workspace day an instant belongs to. Hours before the day-start hour still
 * belong to the previous day, so working past midnight counts as the same day.
 */
export function workspaceDay(at: number, settings: DaySettings): CalendarDate {
  const { year, month, day, hour } = civilTime(at, settings.timeZone);
  const date = format(year, month, day);
  // Comparing local wall-clock hours, not shifting the instant, so a day that a
  // daylight-saving change made 23 or 25 hours long still maps to one date.
  return hour < settings.dayStartHour ? addDays(date, -1) : date;
}
