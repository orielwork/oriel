import type { Clock } from "@core/clock";
import type { Logger } from "@core/logger";

export const nullLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  child: () => nullLogger,
};

export function fixedClock(time: number): Clock {
  return { now: () => time };
}
