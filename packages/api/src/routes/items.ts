import { isJsonContentType, mediaType } from "@api/http/content-type";
import type { AppEnv } from "@api/http/env";
import { problemResponse } from "@api/http/problem";
import { appendUrl, isHttpUrl, itemLinks } from "@api/links";
import { TaskJson, TaskText, toTask } from "@api/task-json";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  archiveCutoff,
  type IdGenerator,
  ITEM_OUTCOMES,
  ITEM_SOURCES,
  ITEM_VIEWS,
  type Item,
  type ItemCursor,
  type NewTaskDraft,
  resolveClientTime,
  type Task,
  type Workspace,
} from "@oriel/core";
import { HTTPException } from "hono/http-exception";

const CaptureSources = z.enum(ITEM_SOURCES);

const ItemFields = {
  id: z.string(),
  text: z.string(),
  source: z.string(),
  payload: z.unknown(),
  payload_expires_at: z.int().nullable(),
  outcome: z.enum(ITEM_OUTCOMES).nullable(),
  processed_at: z.int().nullable(),
  deleted_at: z.int().nullable(),
  deletion_token: z.string().nullable(),
  created_at: z.int(),
  updated_at: z.int(),
  links: z.array(z.string()),
};

type ItemPayload = z.infer<typeof ItemFields.payload>;

const ItemJson = z.object(ItemFields).openapi("Item");

const ItemDetailJson = z
  .object({
    ...ItemFields,
    tasks: z.array(TaskJson),
  })
  .openapi("ItemDetail");

const ItemListJson = z
  .object({
    items: z.array(ItemJson),
    next_cursor: z.string().nullable(),
  })
  .openapi("ItemList");

const CaptureJson = z
  .strictObject({
    id: z.uuid({ version: "v7" }).optional(),
    text: z.string().optional(),
    url: z.string().optional(),
    captured_at: z.int().optional(),
    source: CaptureSources.default("http"),
    payload: z.unknown().optional(),
  })
  .openapi("Capture");

const CaptureForm = z
  .strictObject({
    id: z.string().optional(),
    text: z.string().optional(),
    url: z.string().optional(),
    captured_at: z.string().optional(),
    source: CaptureSources.optional(),
  })
  .openapi("CaptureForm");

const ItemParams = z.object({ id: z.uuid({ version: "v7" }) });

const ListItemsQuery = z.object({
  view: z.enum(ITEM_VIEWS).default("inbox"),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  deleted: z.enum(["true", "false"]).optional(),
});

const DeletedQuery = z.object({ deleted: z.enum(["true", "false"]).optional() });

const TaskDraft = z
  .strictObject({
    title: TaskText,
    next_action: TaskText.optional(),
    trigger: z.string().nullable().optional(),
    deadline: z.iso.date().nullable().optional(),
    planned_for: z.iso.date().nullable().optional(),
  })
  .openapi("TaskDraft");

const ProcessTask = z
  .strictObject({
    outcome: z.literal("task"),
    tasks: z.array(TaskDraft).min(1).max(200),
  })
  .openapi("ProcessTaskItem");

const ProcessNonTask = z
  .strictObject({
    outcome: z.enum(["reference", "discarded", "done_now"]),
    tasks: z.array(TaskDraft).max(0).optional(),
  })
  .openapi("ProcessNonTaskItem");

const ProcessItem = z.union([ProcessTask, ProcessNonTask]).openapi("ItemProcessing");

function toItem(item: Item): z.infer<typeof ItemJson> {
  return {
    id: item.id,
    text: item.text,
    source: item.source,
    payload: item.payload as ItemPayload,
    payload_expires_at: item.payloadExpiresAt,
    outcome: item.outcome,
    processed_at: item.processedAt,
    deleted_at: item.deletedAt,
    deletion_token: item.deletionToken,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
    links: itemLinks(item.text),
  };
}

function toItemDetail(item: Item, tasks: Task[]): z.infer<typeof ItemDetailJson> {
  return { ...toItem(item), tasks: tasks.map(toTask) };
}

const itemResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: ItemJson } },
});

const detailResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: ItemDetailJson } },
});

const captureRoute = createRoute({
  method: "post",
  path: "/items",
  summary: "Capture an item",
  request: {
    body: {
      required: true,
      content: {
        "application/json": { schema: CaptureJson },
        "application/x-www-form-urlencoded": { schema: CaptureForm },
        "text/plain": { schema: z.string() },
      },
    },
  },
  responses: {
    200: itemResponse("The item with that id already exists"),
    201: itemResponse("The captured item"),
    400: problemResponse(
      "Missing text and url, invalid url or timestamp, or unsupported content type",
    ),
    401: problemResponse("Missing or invalid token"),
    404: problemResponse("The workspace no longer exists"),
  },
});

const listRoute = createRoute({
  method: "get",
  path: "/items",
  summary: "List items in the inbox or archive",
  request: { query: ListItemsQuery },
  responses: {
    200: {
      description: "Items oldest first, with a cursor for the next page",
      content: { "application/json": { schema: ItemListJson } },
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
  path: "/items/{id}",
  summary: "Read an item with its tasks",
  request: { params: ItemParams, query: DeletedQuery },
  responses: {
    200: detailResponse("The item and its tasks"),
    400: problemResponse("An invalid item id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The item does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const deleteItemRoute = createRoute({
  method: "delete",
  path: "/items/{id}",
  summary: "Delete an item",
  request: { params: ItemParams },
  responses: {
    204: { description: "The item was deleted" },
    400: problemResponse("An invalid item id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The item does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const RestoreItemJson = z
  .strictObject({ deletion_token: z.string().min(1).max(200) })
  .openapi("RestoreItem");

const restoreItemRoute = createRoute({
  method: "post",
  path: "/items/{id}/restore",
  summary: "Restore a deleted item",
  request: {
    params: ItemParams,
    body: { required: true, content: { "application/json": { schema: RestoreItemJson } } },
  },
  responses: {
    200: itemResponse("The restored item"),
    400: problemResponse("An invalid item id or restore input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The item does not exist"),
    409: problemResponse("The item is not deleted or the deletion token does not match"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const processRoute = createRoute({
  method: "post",
  path: "/items/{id}/process",
  summary: "Process an item",
  request: {
    params: ItemParams,
    body: {
      required: true,
      content: { "application/json": { schema: ProcessItem } },
    },
  },
  responses: {
    200: detailResponse("The processed item and any tasks it created"),
    400: problemResponse("Invalid processing input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The item does not exist"),
    409: problemResponse("The item is not in the inbox"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const reopenRoute = createRoute({
  method: "post",
  path: "/items/{id}/reopen",
  summary: "Reopen a processed item",
  request: { params: ItemParams },
  responses: {
    200: detailResponse("The reopened item"),
    400: problemResponse("An invalid item id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The item does not exist"),
    409: problemResponse("The item cannot be reopened from its current outcome"),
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

function encodeCursor(cursor: ItemCursor): string {
  return `v1:${cursor.createdAt}:${cursor.id}`;
}

function decodeCursor(value: string): ItemCursor {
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

interface CaptureFields {
  id: string | undefined;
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
    nextAction: task.next_action ?? task.title,
    trigger: task.trigger ?? null,
    deadline: task.deadline ?? null,
    plannedFor: task.planned_for ?? null,
  }));
}

export function itemsRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  routes.use("/items", async (c, next) => {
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
  routes.use("/items/:id/process", async (c, next) => {
    if (c.req.method === "POST" && !isJsonContentType(c.req.header("content-type"))) {
      throw new HTTPException(400, { message: "Send the processing input as application/json" });
    }
    await next();
  });
  routes.use("/items/:id/restore", async (c, next) => {
    if (c.req.method === "POST") {
      const type = mediaType(c.req.header("content-type"));
      if (type !== "application/json") {
        throw new HTTPException(400, { message: "Send the restore as application/json" });
      }
      const current = c.req.header("content-type");
      if (current !== undefined && current !== type) {
        const headers = new Headers(c.req.raw.headers);
        headers.set("content-type", type);
        c.req.raw = new Request(c.req.raw, { headers });
      }
    }
    await next();
  });
  return routes
    .openapi(captureRoute, async (c) => {
      const type = mediaType(c.req.header("content-type"));
      let fields: CaptureFields;
      if (type === "application/json") {
        const body = c.req.valid("json") as z.infer<typeof CaptureJson>;
        fields = {
          id: body.id?.toLowerCase(),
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
          text: body.text,
          url: formValue(body.url),
          capturedAt: parseCapturedAt(body.captured_at),
          source: body.source ?? "http",
          payload: undefined,
        };
      } else if (type === "text/plain") {
        fields = {
          id: undefined,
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
      const result = await repo.createItem(workspace, {
        id: fields.id ?? ids.next(),
        text,
        source: fields.source,
        payload: fields.payload ?? null,
        createdAt: capturedAt,
        updatedAt: now,
      });
      return c.json(toItem(result.item), result.created ? 201 : 200);
    })
    .openapi(listRoute, async (c) => {
      const query = c.req.valid("query");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const after =
        query.cursor === undefined || query.cursor === "" ? undefined : decodeCursor(query.cursor);
      const rows = await repo.listItems(workspace.id, {
        view: query.view,
        cutoff: archiveCutoff(clock.now(), workspace.archiveAfterDays),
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
      return c.json({ items: page.map(toItem), next_cursor: nextCursor }, 200);
    })
    .openapi(getRoute, async (c) => {
      const query = c.req.valid("query");
      const { repo } = c.var.adapters;
      const details = await repo.getItem(
        c.var.workspaceId,
        c.req.param("id").toLowerCase(),
        query.deleted === "true",
      );
      if (details === null) {
        throw new HTTPException(404, { message: "The item does not exist" });
      }
      return c.json(toItemDetail(details.item, details.tasks), 200);
    })
    .openapi(deleteItemRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.deleteItem(workspace, c.req.param("id").toLowerCase(), clock.now());
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The item does not exist" });
      }
      return c.body(null, 204);
    })
    .openapi(restoreItemRoute, async (c) => {
      const body = c.req.valid("json");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.restoreItem(
        workspace,
        c.req.param("id").toLowerCase(),
        body.deletion_token,
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The item does not exist" });
      }
      if (result.kind === "not-deleted") {
        throw new HTTPException(409, { message: "The item is not deleted" });
      }
      if (result.kind === "token-mismatch") {
        throw new HTTPException(409, { message: "The deletion token does not match" });
      }
      if (result.kind !== "ok") {
        throw new HTTPException(409, { message: "The item cannot be restored" });
      }
      return c.json(toItem(result.record), 200);
    })
    .openapi(processRoute, async (c) => {
      const body = c.req.valid("json");
      let tasks: z.infer<typeof TaskDraft>[];
      if (body.outcome === "task") {
        if (body.tasks === undefined || body.tasks.length === 0) {
          throw new HTTPException(400, { message: "tasks must list at least one task" });
        }
        tasks = body.tasks;
      } else {
        if (body.tasks !== undefined && body.tasks.length > 0) {
          throw new HTTPException(400, { message: "tasks only apply when outcome is task" });
        }
        tasks = [];
      }
      const { repo, clock, ids } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.processItem(
        workspace,
        c.req.param("id").toLowerCase(),
        body.outcome,
        toDrafts(tasks, ids),
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The item does not exist" });
      }
      if (result.kind === "conflict") {
        throw new HTTPException(409, { message: "The item is not in the inbox" });
      }
      return c.json(toItemDetail(result.item, result.tasks), 200);
    })
    .openapi(reopenRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.reopenItem(workspace, c.req.param("id").toLowerCase(), clock.now());
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The item does not exist" });
      }
      if (result.kind === "conflict") {
        throw new HTTPException(409, {
          message: "The item cannot be reopened from its current outcome",
        });
      }
      return c.json(toItemDetail(result.item, result.tasks), 200);
    });
}
