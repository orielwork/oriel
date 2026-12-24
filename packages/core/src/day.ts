export const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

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

function zoneOffset(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);

  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  const civil = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
  return civil - Math.floor(at / 1000) * 1000;
}

function format(year: number, month: number, day: number): CalendarDate {
  const pad = (part: number, width: number) => String(part).padStart(width, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function midnightUtc(date: CalendarDate): number {
  const midnight = new Date(0);
  midnight.setUTCFullYear(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
  return midnight.getTime();
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  const shifted = new Date(midnightUtc(date) + days * DAY_MS);
  return format(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return (midnightUtc(to) - midnightUtc(from)) / DAY_MS;
}

export function workspaceDay(at: number, settings: DaySettings): CalendarDate {
  const { year, month, day, hour } = civilTime(at, settings.timeZone);
  const date = format(year, month, day);
  return hour < settings.dayStartHour ? addDays(date, -1) : date;
}

export function isTimeZone(value: string): boolean {
  if (/^[+-]/.test(value)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function dayStartAt(date: CalendarDate, settings: DaySettings): number {
  const civil = midnightUtc(date) + settings.dayStartHour * HOUR_MS;
  // Intl only maps an instant to a civil time, so invert it by guessing an offset and
  // checking that the instant it produces reports the same one back.
  const guessed = zoneOffset(civil, settings.timeZone);
  const corrected = zoneOffset(civil - guessed, settings.timeZone);
  if (corrected === guessed) {
    return civil - guessed;
  }
  const settled = zoneOffset(civil - corrected, settings.timeZone);
  if (settled === corrected) {
    return civil - corrected;
  }
  // Neither offset agrees, so the clocks skipped this civil time entirely. The smaller offset
  // moves forward to the first instant the day actually has, rather than back into the day before.
  return civil - Math.min(corrected, settled);
}
