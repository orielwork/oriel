import { mediaType } from "@api/http/content-type";
import type { AppEnv } from "@api/http/env";
import { problemResponse } from "@api/http/problem";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { type CarryTask, type DailyStats, daysBetween, type Workspace } from "@oriel/core";
import { HTTPException } from "hono/http-exception";

const CloseTaskJson = z
  .strictObject({
    id: z.uuid({ version: "v7" }),
    planned_for: z.iso.date(),
  })
  .openapi("CloseTask");

const CloseJson = z
  .strictObject({
    tasks: z
      .array(CloseTaskJson)
      .max(200)
      .refine(
        (tasks) => new Set(tasks.map((task) => task.id.toLowerCase())).size === tasks.length,
        "task ids must be unique",
      )
      .optional(),
  })
  .openapi("CloseDay");

const CloseResultJson = z
  .object({
    day: z.iso.date(),
    tasks_planned: z.int(),
    tasks_carried: z.int(),
    tasks_returned: z.int(),
  })
  .openapi("CloseResult");

const ClosePreviewJson = z
  .object({
    day: z.iso.date(),
    tasks_planned: z.int(),
    tasks_done: z.int(),
    tasks_dropped: z.int(),
    tasks_open: z.int(),
  })
  .openapi("ClosePreview");

// Every day asked for is a row built in memory and written in one transaction.
const MAX_STATS_RANGE_DAYS = 366;

const StatsQuery = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
});

const DailyStatsJson = z
  .object({
    day: z.iso.date(),
    captures_captured: z.int(),
    captures_processed: z.int(),
    tasks_created: z.int(),
    tasks_planned: z.int().nullable(),
    tasks_completed: z.int(),
    tasks_dropped: z.int(),
    tasks_carried: z.int().nullable(),
    tasks_returned: z.int().nullable(),
    sessions: z.int(),
    focus_ms: z.int(),
    break_ms: z.int(),
    interrupted_ms: z.int(),
    interruptions: z.int(),
    swept: z.boolean(),
    closed: z.boolean(),
    computed_at: z.int(),
  })
  .openapi("DailyStats");

const StatsJson = z.object({ stats: z.array(DailyStatsJson) }).openapi("Stats");

function workspaceOrThrow(workspace: Workspace | null): Workspace {
  if (workspace === null) {
    throw new HTTPException(404, { message: "The workspace no longer exists" });
  }
  return workspace;
}

function toDailyStats(stats: DailyStats): z.infer<typeof DailyStatsJson> {
  return {
    day: stats.day,
    captures_captured: stats.capturesCaptured,
    captures_processed: stats.capturesProcessed,
    tasks_created: stats.tasksCreated,
    tasks_planned: stats.tasksPlanned,
    tasks_completed: stats.tasksCompleted,
    tasks_dropped: stats.tasksDropped,
    tasks_carried: stats.tasksCarried,
    tasks_returned: stats.tasksReturned,
    sessions: stats.sessions,
    focus_ms: stats.focusMs,
    break_ms: stats.breakMs,
    interrupted_ms: stats.interruptedMs,
    interruptions: stats.interruptions,
    swept: stats.swept,
    closed: stats.closed,
    computed_at: stats.computedAt,
  };
}

const closeRoute = createRoute({
  method: "post",
  path: "/close",
  summary: "Close the day",
  request: {
    body: {
      required: false,
      content: { "application/json": { schema: CloseJson } },
    },
  },
  responses: {
    200: {
      description: "The close snapshot",
      content: { "application/json": { schema: CloseResultJson } },
    },
    400: problemResponse("Invalid close input or a date that is not later than the close day"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task or workspace does not exist"),
    409: problemResponse("The task cannot be carried from its current day or status"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const closePreviewRoute = createRoute({
  method: "get",
  path: "/close",
  summary: "Read what closing the day would record",
  responses: {
    200: {
      description: "The day's counts, as the close would record them",
      content: { "application/json": { schema: ClosePreviewJson } },
    },
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The workspace no longer exists"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const statsRoute = createRoute({
  method: "get",
  path: "/stats",
  summary: `Read daily stats for a date range of at most ${MAX_STATS_RANGE_DAYS} days`,
  request: { query: StatsQuery },
  responses: {
    200: {
      description: "The rebuilt daily stats, one row per day",
      content: { "application/json": { schema: StatsJson } },
    },
    400: problemResponse("An invalid or too wide date range"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The workspace no longer exists"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const eraseActivityRoute = createRoute({
  method: "delete",
  path: "/activity",
  summary: "Erase the activity log and daily stats",
  responses: {
    204: { description: "The activity log and daily stats were erased" },
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The workspace no longer exists"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

export function activityRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  routes.use("/close", async (c, next) => {
    if (c.req.method === "POST") {
      const type = mediaType(c.req.header("content-type"));
      if (type === undefined && c.req.raw.body !== null) {
        throw new HTTPException(400, { message: "Send the close as application/json" });
      }
      if (type !== undefined && type !== "application/json") {
        throw new HTTPException(400, { message: "Send the close as application/json" });
      }
      const current = c.req.header("content-type");
      if (type === "application/json" && current !== type) {
        const headers = new Headers(c.req.raw.headers);
        headers.set("content-type", type);
        c.req.raw = new Request(c.req.raw, { headers });
      }
    }
    await next();
  });
  return routes
    .openapi(closeRoute, async (c) => {
      const body = c.req.valid("json") ?? {};
      const carry: CarryTask[] = (body.tasks ?? []).map((task) => ({
        id: task.id.toLowerCase(),
        plannedFor: task.planned_for,
      }));
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const now = clock.now();
      await repo.cleanup(workspace.id, now);
      const result = await repo.closeDay(workspace, carry, now);
      if (result.kind === "missing-task") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind === "task-not-open") {
        throw new HTTPException(409, {
          message: "The task cannot be carried from its current status",
        });
      }
      if (result.kind === "task-not-today") {
        throw new HTTPException(409, { message: "The task is not planned for the close day" });
      }
      if (result.kind === "invalid-day") {
        throw new HTTPException(400, {
          message: "planned_for must be later than the close day",
        });
      }
      return c.json(
        {
          day: result.summary.day,
          tasks_planned: result.summary.tasksPlanned,
          tasks_carried: result.summary.tasksCarried,
          tasks_returned: result.summary.tasksReturned,
        },
        200,
      );
    })
    .openapi(closePreviewRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const preview = await repo.previewClose(workspace, clock.now());
      return c.json(
        {
          day: preview.day,
          tasks_planned: preview.tasksPlanned,
          tasks_done: preview.tasksDone,
          tasks_dropped: preview.tasksDropped,
          tasks_open: preview.tasksOpen,
        },
        200,
      );
    })
    .openapi(statsRoute, async (c) => {
      const query = c.req.valid("query");
      if (daysBetween(query.from, query.to) < 0) {
        throw new HTTPException(400, { message: "from must not be after to" });
      }
      if (daysBetween(query.from, query.to) + 1 > MAX_STATS_RANGE_DAYS) {
        throw new HTTPException(400, {
          message: `The range must cover at most ${MAX_STATS_RANGE_DAYS} days`,
        });
      }
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const rows = await repo.dailyStats(workspace.id, query.from, query.to, clock.now());
      return c.json({ stats: rows.map(toDailyStats) }, 200);
    })
    .openapi(eraseActivityRoute, async (c) => {
      const { repo } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      await repo.eraseActivity(workspace.id);
      return c.body(null, 204);
    });
}
