export const DAY_MS = 86_400_000;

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
  // Searched against workspaceDay rather than computed from a zone offset. The start hour can
  // be a clock reading its zone skips or repeats, where no offset names the boundary: the day
  // then begins at the shift itself, or at the first of two readings. Asking the function that
  // decides which day an instant belongs to is the only way the answer cannot disagree with it.
  let low = midnightUtc(date) - 2 * DAY_MS;
  let high = midnightUtc(date) + 2 * DAY_MS;
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (workspaceDay(middle, settings) < date) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}
