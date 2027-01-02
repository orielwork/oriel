import type { AppEnv } from "@api/http/env";
import { requireJsonBody } from "@api/http/json-body";
import { problemResponse } from "@api/http/problem";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  resolveClientTime,
  SESSION_EVENT_TYPES,
  SESSION_STATES,
  type Session,
  type SessionDetails,
  type SessionEvent,
  type SessionEventInput,
  sessionLimits,
  sessionTiming,
  type Workspace,
} from "@oriel/core";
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
    focus_since: z.int().nullable().openapi({
      description:
        "When the current stretch of focus began, in UTC milliseconds, or null when the session is not focusing",
    }),
    focus_carried_ms: z.int().openapi({
      description:
        "Focus already on the ring when this stretch began. An interruption keeps it; a break or an answered check-in starts again from 0. It is 0 while the session is not focusing",
    }),
    check_in_due_at: z.int().nullable().openapi({
      description:
        "When focus stops counting and the session asks whether it is still being worked on, or null when it is not focusing",
    }),
    break_due_at: z.int().nullable().openapi({
      description:
        "When the suggested break is over, or null when the session is not on one. Nothing enforces the length",
    }),
    abandoned_at: z.int().nullable().openapi({
      description:
        "When a break or interruption ran long enough that the sitting counts as over. The next write ends the session there",
    }),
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
      note_title: NoteText.optional(),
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
    // A check-in answers "still focusing?". Its `at` is the moment the focus being attested to
    // ran until, which is why a past one is the point of it rather than a tolerance.
    z.strictObject({
      type: z.literal("checkin"),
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

function toSessionDetail(
  details: SessionDetails,
  workspace: Workspace,
  now: number,
): z.infer<typeof SessionDetailJson> {
  const timing = sessionTiming(details.events, now, sessionLimits(workspace));
  return {
    ...toSession(details.session),
    events: details.events.map(toSessionEvent),
    durations: {
      focus_ms: timing.durations.focusMs,
      interrupted_ms: timing.durations.interruptedMs,
      break_ms: timing.durations.breakMs,
      interruptions: timing.durations.interruptions,
    },
    focus_since: timing.focusSince,
    focus_carried_ms: timing.focusCarriedMs,
    check_in_due_at: timing.checkInDueAt,
    break_due_at: timing.breakDueAt,
    abandoned_at: timing.abandonedAt,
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
  summary: "Read the running session, its events and its timing",
  responses: {
    200: sessionDetailResponse("The active session"),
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
  summary: "Interrupt, break, resume, check in on or end a session",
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

export function sessionsRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  routes.use("/sessions", async (c, next) => {
    if (c.req.method === "POST") {
      requireJsonBody(c, "Send the session as application/json");
    }
    await next();
  });
  routes.use("/sessions/:id/events", async (c, next) => {
    if (c.req.method === "POST") {
      requireJsonBody(c, "Send the event as application/json");
    }
    await next();
  });
  routes.use("/sessions/:id/restore", async (c, next) => {
    if (c.req.method === "POST") {
      requireJsonBody(c, "Send the restore as application/json", { optional: true });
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
          plannedFocusMinutes: body.planned_focus_minutes ?? workspace.focusMinutes,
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
      if (result.kind === "tombstone") {
        throw new HTTPException(409, { message: "The session id was permanently deleted" });
      }
      return c.json(toSession(result.details.session), result.created ? 201 : 200);
    })
    .openapi(activeSessionRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const now = clock.now();
      const details = await repo.getActiveSession(workspace.id);
      // A sitting left on a break is over, so it is not handed out as the running one even while
      // its row is still open: reading must not be the request that ends it, and the next write
      // or the clean-up will. Answering with it would put a dead session on the screen that no
      // event could close.
      const session = details === null ? null : toSessionDetail(details, workspace, now);
      if (session === null || session.abandoned_at !== null) {
        throw new HTTPException(404, { message: "There is no active session" });
      }
      return c.json(session, 200);
    })
    .openapi(getSessionRoute, async (c) => {
      const query = c.req.valid("query");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const details = await repo.getSession(
        c.var.workspaceId,
        c.req.param("id").toLowerCase(),
        query.deleted === "true",
      );
      if (details === null) {
        throw new HTTPException(404, { message: "The session does not exist" });
      }
      return c.json(toSessionDetail(details, workspace, clock.now()), 200);
    })
    .openapi(sessionEventRoute, async (c) => {
      const body = c.req.valid("json");
      const { repo, clock } = c.var.adapters;
      const now = clock.now();
      const at = resolveAt(body.at, now);
      // The title belongs to the capture the note becomes, so a title with no note would be a
      // title with nowhere to go: the interruption writes no capture at all without the text.
      if (body.type === "interrupt" && body.note_title !== undefined && body.note === undefined) {
        throw new HTTPException(400, { message: "note_title needs a note to belong to" });
      }
      const event: SessionEventInput =
        body.type === "interrupt"
          ? {
              type: "interrupt",
              note: body.note ?? null,
              noteTitle: body.note_title ?? null,
              at,
            }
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
      return c.json(toSessionDetail(result.details, workspace, now), 200);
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
