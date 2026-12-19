export const CLIENT_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function resolveClientTime(at: number | undefined, now: number): number | null {
  if (at === undefined) {
    return now;
  }
  if (at > now + CLIENT_CLOCK_SKEW_MS) {
    return null;
  }
  return at > now ? now : at;
}
