import { env } from "cloudflare:workers";
import { createApp, staticTokenAuthenticator, systemClock, uuidV7Ids } from "@oriel/api";
import { DEFAULT_WORKSPACE_NAME } from "@oriel/core";
import { createD1Database, createRepository, ensureWorkspace } from "@oriel/db/d1";
import { consoleLogger } from "@worker/logger";

const db = createD1Database(env.DB);
const repo = createRepository(db, uuidV7Ids);
const logger = consoleLogger();

// The id is kept and the promise is not: a promise belongs to the request that started it, and
// another request waiting on it can hang.
let knownWorkspaceId: string | undefined;

async function workspaceId(): Promise<string> {
  if (knownWorkspaceId === undefined) {
    const workspace = await ensureWorkspace(db, {
      id: uuidV7Ids.next(),
      name: DEFAULT_WORKSPACE_NAME,
      now: systemClock.now(),
    });
    knownWorkspaceId = workspace.id;
  }
  return knownWorkspaceId;
}

// Built while the Worker starts, which has a second of its own. Inside a request it would come
// out of the 10 ms of CPU the free plan allows.
const app = createApp(
  {
    clock: systemClock,
    ids: uuidV7Ids,
    logger,
    repo,
    auth: staticTokenAuthenticator(() => env.ORIEL_TOKEN, workspaceId),
  },
  {
    // Cloudflare sets this itself and drops any the client sent.
    getConnInfo: (c) => {
      const address = c.req.header("cf-connecting-ip");
      return { remote: address === undefined ? {} : { address } };
    },
    requestTimeoutMs: 30_000,
    bodyLimitBytes: 1_048_576,
    cleanUpOnRequest: false,
    allowRequest: async (address) => (await env.RATE_LIMITER.limit({ key: address })).success,
  },
);

export default {
  fetch: (request, bindings, context) => app.fetch(request, bindings, context),

  async scheduled() {
    const result = await repo.cleanup(await workspaceId(), systemClock.now());
    logger.info({ ...result }, "cleaned up");
  },
} satisfies ExportedHandler<Cloudflare.Env>;
