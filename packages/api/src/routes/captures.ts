import { isJsonContentType, jsonBodyProblem, mediaType } from "@api/http/content-type";
import type { AppEnv } from "@api/http/env";
import { problemResponse } from "@api/http/problem";
import { appendUrl, captureLinks, isHttpUrl } from "@api/links";
import { FreeText, StepText, TaskJson, TaskText, toTask } from "@api/task-json";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  CAPTURE_SOURCES,
  CAPTURE_VIEWS,
  type Capture,
  type CaptureCursor,
  type CaptureProcessing,
  dayStartAt,
  type IdGenerator,
  type NewTaskDraft,
  olderCutoff,
  type ReplacedDescription,
  resolveClientTime,
  type TaskDetails,
  type Workspace,
} from "@oriel/core";
import { HTTPException } from "hono/http-exception";

const CaptureSources = z.enum(CAPTURE_SOURCES);

const CaptureFields = {
  id: z.string(),
  title: z.string().nullable(),
  text: z.string(),
  source: z.string(),
  payload: z.unknown(),
  payload_expires_at: z.int().nullable(),
  processed_at: z.int().nullable(),
  deleted_at: z.int().nullable(),
  deletion_token: z.string().nullable(),
  created_at: z.int(),
  updated_at: z.int(),
  links: z.array(z.string()),
};

type CapturePayload = z.infer<typeof CaptureFields.payload>;

const CaptureJson = z.object(CaptureFields).openapi("Capture");

const CaptureListJson = z
  .object({
    captures: z.array(CaptureJson),
    next_cursor: z.string().nullable(),
  })
  .openapi("CaptureList");

const ReplacedJson = z
  .object({
    task_id: z.string(),
    previous_description: z.string().nullable(),
  })
  .openapi("CaptureReplacedDescription");

const ProcessedJson = z
  .object({
    capture: CaptureJson,
    tasks: z.array(TaskJson),
    replaced: ReplacedJson.nullable().openapi({
      description:
        "The description that adding the capture's text wrote over, for an undo to put back",
    }),
  })
  .openapi("CaptureProcessed");

const CaptureInput = z
  .strictObject({
    id: z.uuid({ version: "v7" }).optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    url: z.string().optional(),
    captured_at: z.int().optional(),
    source: CaptureSources.default("http"),
    payload: z.unknown().optional(),
  })
  .openapi("CaptureInput");

const CaptureForm = z
  .strictObject({
    id: z.string().optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    url: z.string().optional(),
    captured_at: z.string().optional(),
    source: CaptureSources.optional(),
  })
  .openapi("CaptureForm");

const CaptureParams = z.object({ id: z.uuid({ version: "v7" }) });

const ListCapturesQuery = z.object({
  view: z.enum(CAPTURE_VIEWS).default("inbox"),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  deleted: z.enum(["true", "false"]).optional(),
});

const DeletedQuery = z.object({ deleted: z.enum(["true", "false"]).optional() });

const TaskDraft = z
  .strictObject({
    title: TaskText,
    description: FreeText.nullable().optional(),
    first_step: StepText.optional().openapi({
      description:
        "The one field processing never pre-fills, because writing it is the plan. Required unless the task is already done, which has no plan to make",
    }),
    deadline: z.iso.date().nullable().optional(),
    already_done: z.boolean().optional(),
  })
  .refine((task) => task.already_done === true || task.first_step !== undefined, {
    message: "first_step is required unless already_done is true",
    path: ["first_step"],
  })
  .openapi("TaskDraft");

const MakeTasks = z
  .strictObject({
    tasks: z.array(TaskDraft).max(200).optional(),
  })
  .openapi("CaptureIntoTasks");

const AddToTask = z
  .strictObject({
    task_id: z.uuid({ version: "v7" }),
    description: FreeText.openapi({
      description: "What the user kept of the capture's text, written over the task's description",
    }),
  })
  .openapi("CaptureIntoTask");

const ProcessCapture = z.union([AddToTask, MakeTasks]).openapi("CaptureProcessing");

function toCapture(capture: Capture): z.infer<typeof CaptureJson> {
  return {
    id: capture.id,
    title: capture.title,
    text: capture.text,
    source: capture.source,
    payload: capture.payload as CapturePayload,
    payload_expires_at: capture.payloadExpiresAt,
    processed_at: capture.processedAt,
    deleted_at: capture.deletedAt,
    deletion_token: capture.deletionToken,
    created_at: capture.createdAt,
    updated_at: capture.updatedAt,
    links: captureLinks(capture.text),
  };
}

function toProcessed(
  capture: Capture,
  tasks: TaskDetails[],
  replaced: ReplacedDescription | null,
): z.infer<typeof ProcessedJson> {
  return {
    capture: toCapture(capture),
    tasks: tasks.map(toTask),
    replaced:
      replaced === null
        ? null
        : { task_id: replaced.taskId, previous_description: replaced.previousDescription },
  };
}

const captureResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: CaptureJson } },
});

const processedResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: ProcessedJson } },
});

const captureRoute = createRoute({
  method: "post",
  path: "/captures",
  summary: "Capture something",
  request: {
    body: {
      required: true,
      content: {
        "application/json": { schema: CaptureInput },
        "application/x-www-form-urlencoded": { schema: CaptureForm },
        "text/plain": { schema: z.string() },
      },
    },
  },
  responses: {
    200: captureResponse("The capture with that id already exists"),
    201: captureResponse("The new capture"),
    400: problemResponse(
      "Missing text and url, invalid url or timestamp, or unsupported content type",
    ),
    401: problemResponse("Missing or invalid token"),
    404: problemResponse("The workspace no longer exists"),
  },
});

const listRoute = createRoute({
  method: "get",
  path: "/captures",
  summary: "List captures in the inbox, the older list, Processed or the trash",
  request: { query: ListCapturesQuery },
  responses: {
    200: {
      description: "Captures, oldest first to drain and newest first to search",
      content: { "application/json": { schema: CaptureListJson } },
    },
    400: problemResponse("An invalid cursor or query"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The workspace no longer exists"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const getRoute = createRoute({
  method: "get",
  path: "/captures/{id}",
  summary: "Read a capture",
  request: { params: CaptureParams, query: DeletedQuery },
  responses: {
    200: captureResponse("The capture"),
    400: problemResponse("An invalid capture id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The capture does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const deleteCaptureRoute = createRoute({
  method: "delete",
  path: "/captures/{id}",
  summary: "Delete a capture to the trash",
  request: { params: CaptureParams },
  responses: {
    204: { description: "The capture was deleted" },
    400: problemResponse("An invalid capture id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The capture does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const purgeCaptureRoute = createRoute({
  method: "delete",
  path: "/captures/{id}/permanent",
  summary: "Delete a capture permanently, retaining nothing",
  request: { params: CaptureParams },
  responses: {
    204: { description: "The capture was deleted permanently" },
    400: problemResponse("An invalid capture id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The capture does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const RestoreCaptureJson = z
  .strictObject({ deletion_token: z.string().min(1).max(200).optional() })
  .openapi("RestoreCapture");

const restoreCaptureRoute = createRoute({
  method: "post",
  path: "/captures/{id}/restore",
  summary: "Restore a deleted capture",
  request: {
    params: CaptureParams,
    body: { required: false, content: { "application/json": { schema: RestoreCaptureJson } } },
  },
  responses: {
    200: captureResponse("The restored capture"),
    400: problemResponse("An invalid capture id or restore input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The capture does not exist"),
    409: problemResponse("The capture is not deleted or the deletion token does not match"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const ClearProcessedQuery = z.object({
  before: z.iso.date().optional(),
});

const ClearedJson = z
  .object({
    cleared: z.int(),
    deletion_token: z.string().nullable(),
  })
  .openapi("CapturesCleared");

const clearProcessedRoute = createRoute({
  method: "post",
  path: "/captures/clear-processed",
  summary: "Delete processed captures to the trash",
  request: { query: ClearProcessedQuery },
  responses: {
    200: {
      description: "How many captures went to the trash, and the token that undoes the clear",
      content: { "application/json": { schema: ClearedJson } },
    },
    400: problemResponse("An invalid before date"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The workspace no longer exists"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const processRoute = createRoute({
  method: "post",
  path: "/captures/{id}/process",
  summary: "Process a capture into tasks, add its text to a task, or dismiss it",
  request: {
    params: CaptureParams,
    body: {
      required: true,
      content: { "application/json": { schema: ProcessCapture } },
    },
  },
  responses: {
    200: processedResponse("The processed capture and every task it created"),
    400: problemResponse("Invalid processing input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The capture, or the task its text was addressed to, does not exist"),
    409: problemResponse("The capture has already been processed"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const reopenRoute = createRoute({
  method: "post",
  path: "/captures/{id}/reopen",
  summary: "Reopen a processed capture",
  request: { params: CaptureParams },
  responses: {
    200: captureResponse("The reopened capture"),
    400: problemResponse("An invalid capture id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The capture does not exist"),
    409: problemResponse("The capture was never processed"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

function workspaceOrThrow(workspace: Workspace | null): Workspace {
  if (workspace === null) {
    throw new HTTPException(404, { message: "The workspace no longer exists" });
  }
  return workspace;
}

function encodeCursor(cursor: CaptureCursor): string {
  return `v1:${cursor.createdAt}:${cursor.id}`;
}

function decodeCursor(value: string): CaptureCursor {
  const parts = value.split(":");
  if (parts.length !== 3 || parts[0] !== "v1" || !/^-?\d+$/.test(parts[1] ?? "") || !parts[2]) {
    throw new HTTPException(400, { message: "The cursor is not valid" });
  }
  const createdAt = Number(parts[1]);
  if (!Number.isSafeInteger(createdAt)) {
    throw new HTTPException(400, { message: "The cursor is not valid" });
  }
  return { createdAt, id: parts[2] };
}

interface CaptureFieldValues {
  id: string | undefined;
  title: string | undefined;
  text: string | undefined;
  url: string | undefined;
  capturedAt: number | undefined;
  source: string;
  payload: unknown;
}

function formValue(value: string | undefined): string | undefined {
  return value === undefined || value === "" ? undefined : value;
}

function parseCapturedAt(value: string | undefined): number | undefined {
  const normalized = formValue(value);
  if (normalized === undefined) {
    return undefined;
  }
  if (!/^-?\d+$/.test(normalized)) {
    throw new HTTPException(400, { message: "captured_at must be UTC milliseconds" });
  }
  const at = Number(normalized);
  if (!Number.isSafeInteger(at)) {
    throw new HTTPException(400, { message: "captured_at must be UTC milliseconds" });
  }
  return at;
}

function toDrafts(tasks: z.infer<typeof TaskDraft>[], ids: IdGenerator): NewTaskDraft[] {
  return tasks.map((task) => ({
    id: ids.next(),
    title: task.title,
    description: task.description ?? null,
    firstStep: task.first_step ?? null,
    deadline: task.deadline ?? null,
    alreadyDone: task.already_done ?? false,
  }));
}

function toProcessing(body: z.infer<typeof ProcessCapture>, ids: IdGenerator): CaptureProcessing {
  return "task_id" in body
    ? { kind: "task-text", taskId: body.task_id.toLowerCase(), description: body.description }
    : { kind: "tasks", tasks: toDrafts(body.tasks ?? [], ids) };
}
export function capturesRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  routes.use("/captures", async (c, next) => {
    if (c.req.method === "POST") {
      const type = mediaType(c.req.header("content-type"));
      if (
        type !== "application/json" &&
        type !== "application/x-www-form-urlencoded" &&
        type !== "text/plain"
      ) {
        throw new HTTPException(400, {
          message: "Send the capture as application/json, a form or text/plain",
        });
      }
      const current = c.req.header("content-type");
      if (type !== undefined && current !== undefined && current !== type) {
        const headers = new Headers(c.req.raw.headers);
        headers.set("content-type", type);
        c.req.raw = new Request(c.req.raw, { headers });
      }
    }
    await next();
  });
  routes.use("/captures/:id/process", async (c, next) => {
    if (c.req.method === "POST" && !isJsonContentType(c.req.header("content-type"))) {
      throw new HTTPException(400, { message: "Send the processing input as application/json" });
    }
    await next();
  });
  routes.use("/captures/:id/restore", async (c, next) => {
    if (c.req.method === "POST") {
      const problem = jsonBodyProblem(c.req.header("content-type"), c.req.raw.body !== null);
      if (problem !== null) {
        throw new HTTPException(400, { message: "Send the restore as application/json" });
      }
      const current = c.req.header("content-type");
      if (current !== undefined && current !== "application/json") {
        const headers = new Headers(c.req.raw.headers);
        headers.set("content-type", "application/json");
        c.req.raw = new Request(c.req.raw, { headers });
      }
    }
    await next();
  });
  return routes
    .openapi(captureRoute, async (c) => {
      const type = mediaType(c.req.header("content-type"));
      let fields: CaptureFieldValues;
      if (type === "application/json") {
        const body = c.req.valid("json") as z.infer<typeof CaptureInput>;
        fields = {
          id: body.id?.toLowerCase(),
          title: body.title,
          text: body.text,
          url: body.url,
          capturedAt: body.captured_at,
          source: body.source,
          payload: body.payload,
        };
      } else if (type === "application/x-www-form-urlencoded") {
        const body = c.req.valid("form") as z.infer<typeof CaptureForm>;
        const id = formValue(body.id)?.toLowerCase();
        if (id !== undefined && !z.uuid({ version: "v7" }).safeParse(id).success) {
          throw new HTTPException(400, { message: "id must be a UUIDv7" });
        }
        fields = {
          id,
          title: formValue(body.title),
          text: body.text,
          url: formValue(body.url),
          capturedAt: parseCapturedAt(body.captured_at),
          source: body.source ?? "http",
          payload: undefined,
        };
      } else if (type === "text/plain") {
        fields = {
          id: undefined,
          title: undefined,
          text: await c.req.text(),
          url: undefined,
          capturedAt: undefined,
          source: "http",
          payload: undefined,
        };
      } else {
        throw new HTTPException(400, { message: "Unsupported capture content type" });
      }

      const { repo, clock, ids } = c.var.adapters;
      const now = clock.now();
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      let text = fields.text ?? "";
      if (fields.url !== undefined) {
        if (!isHttpUrl(fields.url)) {
          throw new HTTPException(400, {
            message: "url must be an absolute http or https URL",
          });
        }
        text = appendUrl(text, fields.url);
      }
      if (text.trim().length === 0) {
        throw new HTTPException(400, { message: "text or url is required" });
      }
      const capturedAt = resolveClientTime(fields.capturedAt, now);
      if (capturedAt === null) {
        throw new HTTPException(400, {
          message: "captured_at cannot be more than 5 minutes in the future",
        });
      }
      if (capturedAt < -8_640_000_000_000_000 || capturedAt > 8_640_000_000_000_000) {
        throw new HTTPException(400, { message: "captured_at is outside the supported range" });
      }
      const result = await repo.createCapture(workspace, {
        id: fields.id ?? ids.next(),
        title: fields.title ?? null,
        text,
        source: fields.source,
        payload: fields.payload ?? null,
        createdAt: capturedAt,
        updatedAt: now,
      });
      return c.json(toCapture(result.capture), result.created ? 201 : 200);
    })
    .openapi(listRoute, async (c) => {
      const query = c.req.valid("query");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const after =
        query.cursor === undefined || query.cursor === "" ? undefined : decodeCursor(query.cursor);
      const rows = await repo.listCaptures(workspace.id, {
        view: query.view,
        cutoff: olderCutoff(clock.now(), workspace.olderAfterDays),
        includeDeleted: query.deleted === "true",
        limit: query.limit + 1,
        ...(after === undefined ? {} : { after }),
      });
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      const nextCursor =
        rows.length > query.limit && last !== undefined
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null;
      return c.json({ captures: page.map(toCapture), next_cursor: nextCursor }, 200);
    })
    .openapi(clearProcessedRoute, async (c) => {
      const query = c.req.valid("query");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const before = query.before === undefined ? null : dayStartAt(query.before, workspace);
      const result = await repo.clearProcessedCaptures(workspace, before, clock.now());
      return c.json({ cleared: result.cleared, deletion_token: result.deletionToken }, 200);
    })
    .openapi(getRoute, async (c) => {
      const query = c.req.valid("query");
      const { repo } = c.var.adapters;
      const capture = await repo.getCapture(
        c.var.workspaceId,
        c.req.param("id").toLowerCase(),
        query.deleted === "true",
      );
      if (capture === null) {
        throw new HTTPException(404, { message: "The capture does not exist" });
      }
      return c.json(toCapture(capture), 200);
    })
    .openapi(deleteCaptureRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.deleteCapture(
        workspace,
        c.req.param("id").toLowerCase(),
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The capture does not exist" });
      }
      return c.body(null, 204);
    })
    .openapi(purgeCaptureRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.deleteCapturePermanently(
        workspace,
        c.req.param("id").toLowerCase(),
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The capture does not exist" });
      }
      return c.body(null, 204);
    })
    .openapi(restoreCaptureRoute, async (c) => {
      const body = c.req.valid("json");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.restoreCapture(
        workspace,
        c.req.param("id").toLowerCase(),
        body?.deletion_token ?? null,
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The capture does not exist" });
      }
      if (result.kind === "not-deleted") {
        throw new HTTPException(409, { message: "The capture is not deleted" });
      }
      if (result.kind === "token-mismatch") {
        throw new HTTPException(409, { message: "The deletion token does not match" });
      }
      if (result.kind !== "ok") {
        throw new HTTPException(409, { message: "The capture cannot be restored" });
      }
      return c.json(toCapture(result.record), 200);
    })
    .openapi(processRoute, async (c) => {
      const body = c.req.valid("json");
      const { repo, clock, ids } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.processCapture(
        workspace,
        c.req.param("id").toLowerCase(),
        toProcessing(body, ids),
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The capture does not exist" });
      }
      if (result.kind === "missing-task") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind === "missing-step") {
        throw new HTTPException(400, {
          message: "first_step is required unless the task is already done",
        });
      }
      if (result.kind === "conflict") {
        throw new HTTPException(409, { message: "The capture has already been processed" });
      }
      return c.json(toProcessed(result.capture, result.tasks, result.replaced), 200);
    })
    .openapi(reopenRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.reopenCapture(
        workspace,
        c.req.param("id").toLowerCase(),
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The capture does not exist" });
      }
      if (result.kind === "conflict") {
        throw new HTTPException(409, { message: "The capture was never processed" });
      }
      return c.json(toCapture(result.capture), 200);
    });
}
