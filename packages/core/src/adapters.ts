import type { Authenticator } from "@core/auth";
import type { Clock } from "@core/clock";
import type { IdGenerator } from "@core/ids";
import type { Logger } from "@core/logger";
import type { Repository } from "@core/repository";

export interface Adapters {
  repo: Repository;
  auth: Authenticator;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
}
