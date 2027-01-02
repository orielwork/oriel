import { isJsonContentType } from "@api/http/content-type";
import type { AppEnv } from "@api/http/env";
import { problemResponse } from "@api/http/problem";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { isTimeZone, type Workspace, type WorkspaceChanges, workspaceDay } from "@oriel/core";
import { HTTPException } from "hono/http-exception";

const Days = z.int().positive();

// A limit longer than a day would be a setting that never fires, which is not a setting.
const Minutes = z.int().positive().max(1440);

const WorkspaceJson = z
  .object({
    id: z.string(),
    name: z.string(),
    time_zone: z.string().openapi({ description: "IANA time zone that decides what today is" }),
    current_day: z.iso.date().openapi({
      description:
        "The workspace's own day right now, from its zone, its day start hour and the server's clock. Computed, never stored",
    }),
    day_start_hour: z.int().min(0).max(23).openapi({
      description: "Hours before this still belong to the previous day",
    }),
    older_after_days: Days.openapi({
      description: "Unprocessed captures older than this move from the inbox to the older list",
    }),
    purge_after_days: Days.nullable().openapi({
      description: "How long the trash keeps a record before emptying it, or null for never",
    }),
    payload_retention_days: Days.openapi({
      description: "How long a capture's raw payload is kept",
    }),
    focus_minutes: Minutes.openapi({
      description: "How long a new session's focus ring runs for before it suggests a break",
    }),
    focus_check_in_minutes: Minutes.openapi({
      description: "How long focus counts for without being attested to, before the session asks",
    }),
    check_in_grace_minutes: Minutes.openapi({
      description: "How long after that question an answer still counts as having been there",
    }),
    abandon_after_minutes: Minutes.openapi({
      description:
        "How long a break or interruption can run before the sitting counts as over. A break always gets at least twice its suggested length",
    }),
    break_minutes: Minutes.openapi({
      description: "How long the suggested break is",
    }),
    longer_breaks: z.boolean().openapi({
      description:
        "Whether longer focus earns a longer break: 3 more minutes past 25 of focus, 5 more past 50",
    }),
    last_purged_at: z
      .int()
      .nullable()
      .openapi({ description: "When a purge last removed rows, or null if none has" }),
    created_at: z.int().openapi({ description: "UTC milliseconds" }),
    updated_at: z.int().openapi({ description: "UTC milliseconds" }),
  })
  .openapi("Workspace");

const WorkspacePatch = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    time_zone: z.string().refine(isTimeZone, "must be an IANA time zone").optional(),
    day_start_hour: z.int().min(0).max(23).optional(),
    older_after_days: Days.optional(),
    purge_after_days: Days.nullable().optional(),
    payload_retention_days: Days.optional(),
    focus_minutes: Minutes.optional(),
    focus_check_in_minutes: Minutes.optional(),
    check_in_grace_minutes: Minutes.optional(),
    abandon_after_minutes: Minutes.optional(),
    break_minutes: Minutes.optional(),
    longer_breaks: z.boolean().optional(),
  })
  .openapi("WorkspaceChanges");

function toJson(workspace: Workspace, now: number): z.infer<typeof WorkspaceJson> {
  return {
    id: workspace.id,
    name: workspace.name,
    current_day: workspaceDay(now, workspace),
    time_zone: workspace.timeZone,
    day_start_hour: workspace.dayStartHour,
    older_after_days: workspace.olderAfterDays,
    purge_after_days: workspace.purgeAfterDays,
    payload_retention_days: workspace.payloadRetentionDays,
    focus_minutes: workspace.focusMinutes,
    focus_check_in_minutes: workspace.focusCheckInMinutes,
    check_in_grace_minutes: workspace.checkInGraceMinutes,
    abandon_after_minutes: workspace.abandonAfterMinutes,
    break_minutes: workspace.breakMinutes,
    longer_breaks: workspace.longerBreaks,
    last_purged_at: workspace.lastPurgedAt,
    created_at: workspace.createdAt,
    updated_at: workspace.updatedAt,
  };
}

function toChanges(patch: z.infer<typeof WorkspacePatch>): WorkspaceChanges {
  const changes: WorkspaceChanges = {};
  if (patch.name !== undefined) changes.name = patch.name;
  if (patch.time_zone !== undefined) changes.timeZone = patch.time_zone;
  if (patch.day_start_hour !== undefined) changes.dayStartHour = patch.day_start_hour;
  if (patch.older_after_days !== undefined) changes.olderAfterDays = patch.older_after_days;
  if (patch.purge_after_days !== undefined) changes.purgeAfterDays = patch.purge_after_days;
  if (patch.payload_retention_days !== undefined) {
    changes.payloadRetentionDays = patch.payload_retention_days;
  }
  if (patch.focus_minutes !== undefined) changes.focusMinutes = patch.focus_minutes;
  if (patch.focus_check_in_minutes !== undefined) {
    changes.focusCheckInMinutes = patch.focus_check_in_minutes;
  }
  if (patch.check_in_grace_minutes !== undefined) {
    changes.checkInGraceMinutes = patch.check_in_grace_minutes;
  }
  if (patch.abandon_after_minutes !== undefined) {
    changes.abandonAfterMinutes = patch.abandon_after_minutes;
  }
  if (patch.break_minutes !== undefined) changes.breakMinutes = patch.break_minutes;
  if (patch.longer_breaks !== undefined) changes.longerBreaks = patch.longer_breaks;
  return changes;
}

const workspaceResponse = {
  description: "The workspace",
  content: { "application/json": { schema: WorkspaceJson } },
};

const read = createRoute({
  method: "get",
  path: "/workspace",
  summary: "Read the workspace settings",
  responses: {
    200: workspaceResponse,
    401: problemResponse("Missing or invalid token"),
    404: problemResponse("The workspace no longer exists"),
  },
});

const update = createRoute({
  method: "patch",
  path: "/workspace",
  summary: "Change the workspace settings",
  request: {
    body: { required: true, content: { "application/json": { schema: WorkspacePatch } } },
  },
  responses: {
    200: workspaceResponse,
    400: problemResponse("An unknown field or a value out of range"),
    401: problemResponse("Missing or invalid token"),
    404: problemResponse("The workspace no longer exists"),
  },
});

function found(workspace: Workspace | null): Workspace {
  if (workspace === null) {
    throw new HTTPException(404, { message: "The workspace no longer exists" });
  }
  return workspace;
}

export function workspaceRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  routes.use("/workspace", async (c, next) => {
    if (c.req.method === "PATCH" && !isJsonContentType(c.req.header("content-type"))) {
      throw new HTTPException(400, { message: "Send the workspace changes as application/json" });
    }
    await next();
  });
  return routes
    .openapi(read, async (c) => {
      const { repo, clock } = c.var.adapters;
      const now = clock.now();
      const workspace = found(await repo.workspace(c.var.workspaceId));
      return c.json(toJson(workspace, now), 200);
    })
    .openapi(update, async (c) => {
      const changes = toChanges(c.req.valid("json"));
      const { repo, clock } = c.var.adapters;
      // One reading of the clock, so a changed zone and the day it implies agree with each other.
      const now = clock.now();
      const workspace = found(
        Object.keys(changes).length === 0
          ? await repo.workspace(c.var.workspaceId)
          : await repo.updateWorkspace(c.var.workspaceId, changes, now),
      );
      return c.json(toJson(workspace, now), 200);
    });
}
