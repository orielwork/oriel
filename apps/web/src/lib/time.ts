const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "always" });

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000_000],
  ["month", 2_592_000_000],
  ["week", 604_800_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

export function timeAgo(at: number, now: number = Date.now()): string {
  const elapsed = now - at;

  for (const [unit, size] of units) {
    if (elapsed >= size) {
      return relative.format(-Math.floor(elapsed / size), unit);
    }
  }
  return "just now";
}

export function formatMoment(at: number, timeZone?: string | undefined): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(at);
}

const shortUnits: [string, number][] = [
  ["y", 31_536_000_000],
  ["mo", 2_592_000_000],
  ["w", 604_800_000],
  ["d", 86_400_000],
  ["h", 3_600_000],
  ["m", 60_000],
];

export function shortTimeAgo(at: number, now: number = Date.now()): string {
  const elapsed = Math.max(0, now - at);
  for (const [unit, size] of shortUnits) {
    if (elapsed >= size) {
      return `${Math.floor(elapsed / size)}${unit} ago`;
    }
  }
  return "now";
}

// A `YYYY-MM-DD` deadline is a calendar date, not an instant, so it is read and formatted in UTC:
// parsing it as local time shifts it a day for anyone west of Greenwich.
export function formatDay(day: string, now: number = Date.now()): string {
  const at = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(at)) {
    return day;
  }
  const sameYear = new Date(at).getUTCFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(at);
}

// A calendar grid works in local `Date`s and a day is stored as `YYYY-MM-DD`, so both
// conversions go through the local parts: `new Date(day)` reads it as UTC midnight and hands
// back the day before for anyone west of Greenwich.
export function dateToDay(at: Date): string {
  const month = `${at.getMonth() + 1}`.padStart(2, "0");
  const day = `${at.getDate()}`.padStart(2, "0");
  return `${at.getFullYear()}-${month}-${day}`;
}

export function dayToDate(day: string): Date | undefined {
  const [year, month, date] = day.split("-").map(Number);
  if (year === undefined || month === undefined || date === undefined) {
    return undefined;
  }
  const at = new Date(year, month - 1, date);
  return Number.isNaN(at.getTime()) ? undefined : at;
}

export function todayDay(now: number = Date.now()): string {
  return dateToDay(new Date(now));
}

export function addDays(day: string, days: number): string {
  const at = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(at)) {
    return day;
  }
  return new Date(at + days * 86_400_000).toISOString().slice(0, 10);
}

// Named where a name is clearer than a date, which is the two days anything is ever planned or
// due for. Anything further out reads better as the date it is.
export function formatDayRelative(day: string, today: string | undefined): string {
  if (today === undefined) {
    return formatDay(day);
  }
  if (day === today) {
    return "Today";
  }
  if (day === addDays(today, 1)) {
    return "Tomorrow";
  }
  if (day === addDays(today, -1)) {
    return "Yesterday";
  }
  return formatDay(day);
}
