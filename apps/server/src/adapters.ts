import type { Adapters, Authenticator, Clock, IdGenerator, Logger, Repository } from "@oriel/core";
import { timingSafeEqual } from "hono/utils/buffer";
import { v7 as uuidv7 } from "uuid";

export const systemClock: Clock = {
  now: () => Date.now(),
};

export const uuidV7Ids: IdGenerator = {
  next: () => uuidv7(),
};

export function staticTokenAuthenticator(token: string, workspaceId: string): Authenticator {
  return {
    workspaceFor: async (candidate) =>
      (await timingSafeEqual(token, candidate)) ? workspaceId : null,
  };
}

export function createAdapters(parts: {
  logger: Logger;
  repo: Repository;
  auth: Authenticator;
}): Adapters {
  return { clock: systemClock, ids: uuidV7Ids, ...parts };
}
