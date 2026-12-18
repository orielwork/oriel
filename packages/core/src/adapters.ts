import type { Clock } from "@core/clock";
import type { IdGenerator } from "@core/ids";
import type { Logger } from "@core/logger";

export interface Adapters {
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
}
