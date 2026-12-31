import type { Adapters, Authenticator, Clock, IdGenerator, Logger, Repository } from "@oriel/core";
import { timingSafeEqual } from "hono/utils/buffer";
import { v7 as uuidv7 } from "uuid";

export const systemClock: Clock = {
  now: () => Date.now(),
};

export const uuidV7Ids: IdGenerator = {
  next: () => uuidv7(),
};

export function staticTokenAuthenticator(
  token: string | (() => string | undefined),
  workspaceId: string | (() => Promise<string>),
): Authenticator {
  return {
    workspaceFor: async (candidate) => {
      const expected = typeof token === "string" ? token : token();
      if (!expected || !(await timingSafeEqual(expected, candidate))) {
        return null;
      }
      return typeof workspaceId === "string" ? workspaceId : workspaceId();
    },
  };
}

export function createAdapters(parts: {
  logger: Logger;
  repo: Repository;
  auth: Authenticator;
}): Adapters {
  return { clock: systemClock, ids: uuidV7Ids, ...parts };
}
