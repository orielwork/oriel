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
