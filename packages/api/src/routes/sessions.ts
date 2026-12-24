import { jsonBodyProblem } from "@api/http/content-type";
import type { AppEnv } from "@api/http/env";
import { problemResponse } from "@api/http/problem";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  DEFAULT_PLANNED_FOCUS_MINUTES,
  resolveClientTime,
  SESSION_EVENT_TYPES,
  SESSION_STATES,
  type Session,
  type SessionDetails,
  type SessionEvent,
  type SessionEventInput,
  sessionDurations,
  type Workspace,
} from "@oriel/core";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";

const SessionFields = {
  id: z.string(),
  task_id: z.string(),
  planned_focus_minutes: z.int(),
  state: z.enum(SESSION_STATES),
  started_at: z.int(),
  ended_at: z.int().nullable(),
  deleted_at: z.int().nullable(),
  deletion_token: z.string().nullable(),
  created_at: z.int(),
  updated_at: z.int(),
};

const SessionJson = z.object(SessionFields).openapi("Session");

const SessionEventJson = z
  .object({
    id: z.string(),
    session_id: z.string(),
    type: z.enum(SESSION_EVENT_TYPES),
    at: z.int(),
    capture_id: z.string().nullable(),
    created_at: z.int(),
  })
  .openapi("SessionEvent");

const SessionDurationsJson = z
  .object({
    focus_ms: z.int(),
    interrupted_ms: z.int(),
    break_ms: z.int(),
    interruptions: z.int(),
  })
  .openapi("SessionDurations");

const SessionDetailJson = z
  .object({
    ...SessionFields,
    events: z.array(SessionEventJson),
    durations: SessionDurationsJson,
  })
  .openapi("SessionDetail");

const NewSessionJson = z
  .strictObject({
    id: z.uuid({ version: "v7" }).optional(),
    task_id: z.uuid({ version: "v7" }),
    planned_focus_minutes: z.int().positive().optional(),
    at: z.int().optional(),
  })
  .openapi("NewSession");

const NoteText = z
  .string()
  .refine((value) => value.trim().length > 0, "must not be blank")
  .refine((value) => !value.includes("\0"), "must not contain NUL");

const SessionEventInputJson = z
  .union([
    z.strictObject({
      type: z.literal("interrupt"),
      note: NoteText.optional(),
      at: z.int().optional(),
    }),
    z.strictObject({
      type: z.literal("break"),
      at: z.int().optional(),
    }),
    z.strictObject({
      type: z.literal("resume"),
      at: z.int().optional(),
    }),
    z.strictObject({
      type: z.literal("end"),
      complete_task: z.boolean().optional(),
      at: z.int().optional(),
    }),
  ])
  .openapi("SessionEventInput");

const SessionParams = z.object({ id: z.uuid({ version: "v7" }) });

const DeletedQuery = z.object({ deleted: z.enum(["true", "false"]).optional() });

function workspaceOrThrow(workspace: Workspace | null): Workspace {
  if (workspace === null) {
    throw new HTTPException(404, { message: "The workspace no longer exists" });
  }
  return workspace;
}

function toSession(session: Session): z.infer<typeof SessionJson> {
  return {
    id: session.id,
    task_id: session.taskId,
    planned_focus_minutes: session.plannedFocusMinutes,
    state: session.state,
    started_at: session.startedAt,
    ended_at: session.endedAt,
    deleted_at: session.deletedAt,
    deletion_token: session.deletionToken,
    created_at: session.createdAt,
    updated_at: session.updatedAt,
  };
}

function toSessionEvent(event: SessionEvent): z.infer<typeof SessionEventJson> {
  return {
    id: event.id,
    session_id: event.sessionId,
    type: event.type,
    at: event.at,
    capture_id: event.captureId,
    created_at: event.createdAt,
  };
}

function toSessionDetail(details: SessionDetails, now: number): z.infer<typeof SessionDetailJson> {
  const durations = sessionDurations(details.events, now);
  return {
    ...toSession(details.session),
    events: details.events.map(toSessionEvent),
    durations: {
      focus_ms: durations.focusMs,
      interrupted_ms: durations.interruptedMs,
      break_ms: durations.breakMs,
      interruptions: durations.interruptions,
    },
  };
}

function resolveAt(at: number | undefined, now: number): number {
  const resolved = resolveClientTime(at, now);
  if (resolved === null) {
    throw new HTTPException(400, {
      message: "at cannot be more than 5 minutes in the future",
    });
  }
  if (resolved < -8_640_000_000_000_000 || resolved > 8_640_000_000_000_000) {
    throw new HTTPException(400, { message: "at is outside the supported range" });
  }
  return resolved;
}

const sessionResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: SessionJson } },
});

const sessionDetailResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: SessionDetailJson } },
});

const createSessionRoute = createRoute({
  method: "post",
  path: "/sessions",
  summary: "Start a focus session on a task",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: NewSessionJson } },
    },
  },
  responses: {
    200: sessionResponse("The session with that id already exists"),
    201: sessionResponse("The started session"),
    400: problemResponse("Invalid session input or timestamp"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task or workspace does not exist"),
    409: problemResponse("A session is already active or the task cannot start one"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const activeSessionRoute = createRoute({
  method: "get",
  path: "/sessions/active",
  summary: "Read the running session",
  responses: {
    200: sessionResponse("The active session"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("There is no active session or the workspace no longer exists"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const getSessionRoute = createRoute({
  method: "get",
  path: "/sessions/{id}",
  summary: "Read a session with its events and durations",
  request: { params: SessionParams, query: DeletedQuery },
  responses: {
    200: sessionDetailResponse("The session, its events and computed durations"),
    400: problemResponse("An invalid session id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The session does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const sessionEventRoute = createRoute({
  method: "post",
  path: "/sessions/{id}/events",
  summary: "Interrupt, break, resume or end a session",
  request: {
    params: SessionParams,
    body: {
      required: true,
      content: { "application/json": { schema: SessionEventInputJson } },
    },
  },
  responses: {
    200: sessionDetailResponse("The session with its updated events and durations"),
    400: problemResponse("Invalid event input or timestamp, or a time before the previous event"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The session does not exist"),
    409: problemResponse("The session cannot take that event from its current state"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const deleteSessionRoute = createRoute({
  method: "delete",
  path: "/sessions/{id}",
  summary: "Delete a session",
  request: { params: SessionParams },
  responses: {
    204: { description: "The session was deleted" },
    400: problemResponse("An invalid session id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The session does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

// Sessions stay out of the trash, so this is the only way one leaves without its task.
const purgeSessionRoute = createRoute({
  method: "delete",
  path: "/sessions/{id}/permanent",
  summary: "Delete a session permanently, with its events",
  request: { params: SessionParams },
  responses: {
    204: { description: "The session was deleted permanently" },
    400: problemResponse("An invalid session id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The session does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const RestoreSessionJson = z
  .strictObject({ deletion_token: z.string().min(1).max(200).optional() })
  .openapi("RestoreSession");

const restoreSessionRoute = createRoute({
  method: "post",
  path: "/sessions/{id}/restore",
  summary: "Restore a deleted session",
  request: {
    params: SessionParams,
    body: { required: false, content: { "application/json": { schema: RestoreSessionJson } } },
  },
  responses: {
    200: sessionResponse("The restored session"),
    400: problemResponse("An invalid session id or restore input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The session does not exist"),
    409: problemResponse(
      "The session is not deleted, the token does not match, its task is deleted, or a session is active",
    ),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

function normalizeJsonRequest(c: Context<AppEnv>, message: string, optional = false): void {
  const hasBody = c.req.raw.body !== null;
  const problem = jsonBodyProblem(c.req.header("content-type"), optional ? hasBody : true);
  if (problem !== null) {
    throw new HTTPException(400, { message });
  }
  const current = c.req.header("content-type");
  if (current !== undefined && current !== "application/json") {
    const headers = new Headers(c.req.raw.headers);
    headers.set("content-type", "application/json");
    c.req.raw = new Request(c.req.raw, { headers });
  }
}

export function sessionsRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  routes.use("/sessions", async (c, next) => {
    if (c.req.method === "POST") {
      normalizeJsonRequest(c, "Send the session as application/json");
    }
    await next();
  });
  routes.use("/sessions/:id/events", async (c, next) => {
    if (c.req.method === "POST") {
      normalizeJsonRequest(c, "Send the event as application/json");
    }
    await next();
  });
  routes.use("/sessions/:id/restore", async (c, next) => {
    if (c.req.method === "POST") {
      normalizeJsonRequest(c, "Send the restore as application/json", true);
    }
    await next();
  });
  return routes
    .openapi(createSessionRoute, async (c) => {
      const body = c.req.valid("json");
      const { repo, clock, ids } = c.var.adapters;
      const now = clock.now();
      const at = resolveAt(body.at, now);
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.createSession(
        workspace,
        {
          id: body.id?.toLowerCase() ?? ids.next(),
          taskId: body.task_id.toLowerCase(),
          plannedFocusMinutes: body.planned_focus_minutes ?? DEFAULT_PLANNED_FOCUS_MINUTES,
          at,
        },
        now,
      );
      if (result.kind === "missing-task") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind === "task-not-open") {
        throw new HTTPException(409, {
          message: "The task cannot start a session from its current status",
        });
      }
      if (result.kind === "active") {
        throw new HTTPException(409, { message: "A session is already active" });
      }
      if (result.kind === "id-taken") {
        throw new HTTPException(409, { message: "The session id is already in use" });
      }
      return c.json(toSession(result.details.session), result.created ? 201 : 200);
    })
    .openapi(activeSessionRoute, async (c) => {
      const { repo } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const details = await repo.getActiveSession(workspace.id);
      if (details === null) {
        throw new HTTPException(404, { message: "There is no active session" });
      }
      return c.json(toSession(details.session), 200);
    })
    .openapi(getSessionRoute, async (c) => {
      const query = c.req.valid("query");
      const { repo, clock } = c.var.adapters;
      const details = await repo.getSession(
        c.var.workspaceId,
        c.req.param("id").toLowerCase(),
        query.deleted === "true",
      );
      if (details === null) {
        throw new HTTPException(404, { message: "The session does not exist" });
      }
      return c.json(toSessionDetail(details, clock.now()), 200);
    })
    .openapi(sessionEventRoute, async (c) => {
      const body = c.req.valid("json");
      const { repo, clock } = c.var.adapters;
      const now = clock.now();
      const at = resolveAt(body.at, now);
      const event: SessionEventInput =
        body.type === "interrupt"
          ? { type: "interrupt", note: body.note ?? null, at }
          : body.type === "end"
            ? { type: "end", completeTask: body.complete_task ?? false, at }
            : { type: body.type, at };
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.applySessionEvent(
        workspace,
        c.req.param("id").toLowerCase(),
        event,
        now,
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The session does not exist" });
      }
      if (result.kind === "earlier-event") {
        throw new HTTPException(400, {
          message: "The event time cannot be earlier than the previous event",
        });
      }
      if (result.kind === "conflict") {
        throw new HTTPException(409, {
          message: "The session cannot take that event from its current state",
        });
      }
      return c.json(toSessionDetail(result.details, now), 200);
    })
    .openapi(deleteSessionRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.deleteSession(
        workspace,
        c.req.param("id").toLowerCase(),
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The session does not exist" });
      }
      return c.body(null, 204);
    })
    .openapi(purgeSessionRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.deleteSessionPermanently(
        workspace,
        c.req.param("id").toLowerCase(),
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The session does not exist" });
      }
      return c.body(null, 204);
    })
    .openapi(restoreSessionRoute, async (c) => {
      const body = c.req.valid("json");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.restoreSession(
        workspace,
        c.req.param("id").toLowerCase(),
        body?.deletion_token ?? null,
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The session does not exist" });
      }
      if (result.kind === "not-deleted") {
        throw new HTTPException(409, { message: "The session is not deleted" });
      }
      if (result.kind === "token-mismatch") {
        throw new HTTPException(409, { message: "The deletion token does not match" });
      }
      if (result.kind === "parent-deleted") {
        throw new HTTPException(409, { message: "Restore the session's task first" });
      }
      if (result.kind === "active-session") {
        throw new HTTPException(409, {
          message: "Restoring the session would create a second active session",
        });
      }
      if (result.kind !== "ok") {
        throw new HTTPException(409, { message: "The session cannot be restored" });
      }
      return c.json(toSession(result.record), 200);
    });
}
