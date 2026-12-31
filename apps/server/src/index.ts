import { join } from "node:path";
import {
  createAdapters,
  createApp,
  staticTokenAuthenticator,
  systemClock,
  uuidV7Ids,
} from "@oriel/api";
import { DEFAULT_WORKSPACE_NAME } from "@oriel/core";
import {
  createDatabase,
  createRepository,
  ensureWorkspace,
  migrateDatabase,
  NewerDatabaseError,
} from "@oriel/db";
import { ConfigError, readConfig } from "@server/config";
import { getConnInfo } from "@server/conninfo";
import { createDatabaseClient, ensureDatabaseDirectory, migrationsFolder } from "@server/database";
import { createLogger } from "@server/logger";
import { serveWeb } from "@server/web";

async function main() {
  const config = readConfig(process.env);
  const logger = createLogger(config.log);

  ensureDatabaseDirectory(config.database.url);
  const client = createDatabaseClient(config.database);
  const db = await createDatabase(client);

  await migrateDatabase(db, migrationsFolder());
  const workspace = await ensureWorkspace(db, {
    id: uuidV7Ids.next(),
    name: DEFAULT_WORKSPACE_NAME,
    now: systemClock.now(),
  });
  logger.info({ workspace_id: workspace.id }, "database ready");

  const repo = createRepository(db, uuidV7Ids);
  await repo.cleanup(workspace.id, systemClock.now());

  const adapters = createAdapters({
    logger,
    repo,
    auth: staticTokenAuthenticator(config.token, workspace.id),
  });

  const webRoot = join(import.meta.dir, "web");
  const app = createApp(adapters, {
    getConnInfo,
    trustedProxyHops: config.http.trustedProxyHops,
    requestTimeoutMs: config.http.requestTimeoutMs,
    bodyLimitBytes: config.http.bodyLimitBytes,
    rateLimit: config.http.rateLimit,
    allowedIps: config.http.allowedIps,
    deniedIps: config.http.deniedIps,
    serveStatic: (request) => serveWeb(request, webRoot),
  });

  const server = Bun.serve({
    hostname: config.server.host,
    port: config.server.port,
    idleTimeout: config.server.idleTimeoutSeconds,
    fetch: (request, bunServer) => app.fetch(request, bunServer),
  });

  logger.info(
    {
      url: `http://${server.hostname}:${server.port}`,
      database: config.database.url,
      rate_limit: config.http.rateLimit.requests || "off",
    },
    "listening",
  );

  const shutdown = async (signal: NodeJS.Signals) => {
    logger.info({ signal }, "shutting down");

    const drained = server.stop();
    const deadline = new Promise<void>((done) => {
      setTimeout(done, config.server.shutdownTimeoutMs).unref();
    });
    await Promise.race([drained, deadline]);
    await server.stop(true);

    client.close();
    logger.info({}, "stopped");
    process.exit(0);
  };

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      void shutdown(signal);
    });
  }
}

try {
  await main();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(`configuration error: ${error.message}`);
    process.exit(1);
  }
  if (error instanceof NewerDatabaseError) {
    console.error(`cannot start: ${error.message}`);
    process.exit(1);
  }
  throw error;
}
