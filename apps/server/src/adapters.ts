import type { Adapters, Clock, IdGenerator, Logger } from "@oriel/core";
import { v7 as uuidv7 } from "uuid";

export const systemClock: Clock = {
  now: () => Date.now(),
};

export const uuidV7Ids: IdGenerator = {
  next: () => uuidv7(),
};

export function createAdapters(logger: Logger): Adapters {
  return { clock: systemClock, ids: uuidV7Ids, logger };
}
