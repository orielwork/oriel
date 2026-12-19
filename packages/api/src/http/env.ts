import type { Adapters, Logger } from "@oriel/core";

export interface AppEnv {
  Variables: {
    adapters: Adapters;
    logger: Logger;
    workspaceId: string;
  };
}
