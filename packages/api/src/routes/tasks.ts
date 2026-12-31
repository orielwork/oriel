import { mediaType } from "@api/http/content-type";
import type { AppEnv } from "@api/http/env";
import { requireJsonBody } from "@api/http/json-body";
import { problemResponse } from "@api/http/problem";
import { FreeText, StepText, TaskJson, TaskText, toTask } from "@api/task-json";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  daysBetween,
  TASK_VIEWS,
  type Task,
  type TaskChanges,
  type TaskCursor,
  type TaskPosition,
  type TaskView,
  type Workspace,
  workspaceDay,
} from "@oriel/core";
import { HTTPException } from "hono/http-exception";

const TaskPositionJson = z
  .union([
    z.literal("end"),
    z.strictObject({ before: z.uuid({ version: "v7" }) }),
    z.strictObject({ after: z.uuid({ version: "v7" }) }),
  ])
  .openapi("TaskPosition");

const NewTaskJson = z
  .strictObject({
    id: z.uuid({ version: "v7" }).optional(),
    title: TaskText,
    description: FreeText.nullable().optional(),
    first_step: StepText.optional().openapi({
      description: "Required only for a task created open; draft and done need none",
    }),
    trigger: FreeText.nullable().optional(),
    deadline: z.iso.date().nullable().optional(),
    planned_for: z.iso.date().nullable().optional(),
    status: z.enum(["draft", "open", "done"]).default("open"),
    position: TaskPositionJson.optional(),
  })
  .openapi("NewTask");

const TaskChangesJson = z
  .strictObject({
    title: TaskText.optional(),
    description: FreeText.nullable().optional(),
    trigger: FreeText.nullable().optional(),
    deadline: z.iso.date().nullable().optional(),
    planned_for: z.iso.date().nullable().optional(),
    position: TaskPositionJson.optional(),
  })
  .openapi("TaskChanges");

const TaskParams = z.object({ id: z.uuid({ version: "v7" }) });

const ListTasksQuery = z.object({
  view: z.enum(TASK_VIEWS).default("planned"),
  date: z.iso.date().optional().openapi({
    description:
      "The day to measure planned and backlog against, as a workspace calendar date. Defaults to the workspace's current_day; open, done, drafts and deleted ignore it",
  }),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  deleted: z.enum(["true", "false"]).optional(),
});

const DeletedQuery = z.object({ deleted: z.enum(["true", "false"]).optional() });

const TaskListJson = z
  .object({
    tasks: z.array(TaskJson),
    next_cursor: z.string().nullable(),
  })
  .openapi("TaskList");

const taskResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: TaskJson } },
});

// A day that has already gone cannot be planned for: the work would be filed somewhere no
// working view looks at and no close can reach. The state still arises from a day passing, which
// is what the close is for, but it is never written on purpose.
function refusePastDay(day: string | null | undefined, today: string): void {
  if (day !== null && day !== undefined && day < today) {
    throw new HTTPException(400, { message: "planned_for must not be a day that has passed" });
  }
}

function toPosition(value: z.infer<typeof TaskPositionJson> | undefined): TaskPosition | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === "end") {
    return { kind: "end" };
  }
  if ("before" in value) {
    return { kind: "before", id: value.before.toLowerCase() };
  }
  return { kind: "after", id: value.after.toLowerCase() };
}

function workspaceOrThrow(workspace: Workspace | null): Workspace {
  if (workspace === null) {
    throw new HTTPException(404, { message: "The workspace no longer exists" });
  }
  return workspace;
}

function invalidCursor(): never {
  throw new HTTPException(400, { message: "The cursor is not valid" });
}

function decodeCursor(view: TaskView, value: string): TaskCursor {
  const parts = value.split(":");
  if (view === "planned") {
    if (parts.length !== 3 || parts[0] !== "t1" || !parts[2]) {
      invalidCursor();
    }
    const rawRank = parts[1] ?? "";
    if (rawRank !== "" && !/^[0-9A-Za-z]+$/.test(rawRank)) {
      invalidCursor();
    }
    return { kind: "rank", rank: rawRank === "" ? null : rawRank, id: parts[2] };
  }
  if (parts.length !== 3 || parts[0] !== "c1" || !parts[2] || !/^-?\d+$/.test(parts[1] ?? "")) {
    invalidCursor();
  }
  const at = Number(parts[1]);
  if (!Number.isSafeInteger(at)) {
    invalidCursor();
  }
  return { kind: "time", at, id: parts[2] };
}

function encodeCursor(view: TaskView, task: Task): string {
  if (view === "planned") {
    return `t1:${task.rank ?? ""}:${task.id}`;
  }
  if (view === "backlog" || view === "open" || view === "drafts") {
    return `c1:${task.createdAt}:${task.id}`;
  }
  return `c1:${task.updatedAt}:${task.id}`;
}

const createTaskRoute = createRoute({
  method: "post",
  path: "/tasks",
  summary: "Create a task directly",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: NewTaskJson } },
    },
  },
  responses: {
    200: taskResponse("The task with that id already exists"),
    201: taskResponse("The created task"),
    400: problemResponse("Invalid task input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task to position against does not exist"),
    409: problemResponse("The task cannot be created with that id or position"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const PlannedDaysQuery = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
});

const PlannedDaysJson = z
  .object({
    days: z.array(z.object({ day: z.iso.date(), tasks: z.int() })),
  })
  .openapi("PlannedDays");

// A calendar asks which days still hold work, which the listing cannot answer: it reads one day
// at a time, and a month grid would be forty-two requests. It counts what the planned view would
// show, so a marked day never opens empty. The range is capped so the answer stays bounded
// whatever is asked for.
const MAX_PLANNED_RANGE_DAYS = 366;

const plannedDaysRoute = createRoute({
  method: "get",
  path: "/tasks/planned-days",
  summary: "Count the open tasks planned for each day in a range",
  request: { query: PlannedDaysQuery },
  responses: {
    200: {
      description: "The days in the range that hold at least one open task, oldest first",
      content: { "application/json": { schema: PlannedDaysJson } },
    },
    400: problemResponse("An invalid or too wide range"),
    401: problemResponse("Missing or invalid token"),
  },
  tags: ["Tasks"],
});

const listTasksRoute = createRoute({
  method: "get",
  path: "/tasks",
  summary: "List tasks in a view",
  request: { query: ListTasksQuery },
  responses: {
    200: {
      description: "Tasks for the view, with a cursor for the next page",
      content: { "application/json": { schema: TaskListJson } },
    },
    400: problemResponse("An invalid cursor or query"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The workspace no longer exists"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const getTaskRoute = createRoute({
  method: "get",
  path: "/tasks/{id}",
  summary: "Read a task",
  request: { params: TaskParams, query: DeletedQuery },
  responses: {
    200: taskResponse("The task"),
    400: problemResponse("An invalid task id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const updateTaskRoute = createRoute({
  method: "patch",
  path: "/tasks/{id}",
  summary: "Edit or plan a task",
  request: {
    params: TaskParams,
    body: {
      required: true,
      content: { "application/json": { schema: TaskChangesJson } },
    },
  },
  responses: {
    200: taskResponse("The updated task"),
    400: problemResponse("Invalid task input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    409: problemResponse("The task cannot be changed or positioned there"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const completeTaskRoute = createRoute({
  method: "post",
  path: "/tasks/{id}/complete",
  summary: "Complete a task",
  request: { params: TaskParams },
  responses: {
    200: taskResponse("The completed task"),
    400: problemResponse("An invalid task id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    409: problemResponse("The task cannot be completed from its current status"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const dropTaskRoute = createRoute({
  method: "post",
  path: "/tasks/{id}/drop",
  summary: "Drop a task",
  request: { params: TaskParams },
  responses: {
    200: taskResponse("The dropped task"),
    400: problemResponse("An invalid task id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    409: problemResponse("The task cannot be dropped from its current status"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const reopenTaskRoute = createRoute({
  method: "post",
  path: "/tasks/{id}/reopen",
  summary: "Reopen a done or dropped task",
  request: { params: TaskParams },
  responses: {
    200: taskResponse("The reopened task"),
    400: problemResponse("An invalid task id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    409: problemResponse("The task cannot be reopened from its current status"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const promoteTaskRoute = createRoute({
  method: "post",
  path: "/tasks/{id}/promote",
  summary: "Take a draft to open",
  request: { params: TaskParams },
  responses: {
    200: taskResponse("The promoted task"),
    400: problemResponse("An invalid task id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    409: problemResponse("The task is not a draft, or has no step to start on"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const deleteTaskRoute = createRoute({
  method: "delete",
  path: "/tasks/{id}",
  summary: "Delete a task",
  request: { params: TaskParams },
  responses: {
    204: { description: "The task and its sessions were deleted" },
    400: problemResponse("An invalid task id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const purgeTaskRoute = createRoute({
  method: "delete",
  path: "/tasks/{id}/permanent",
  summary: "Delete a task permanently, with its steps and sessions",
  request: { params: TaskParams },
  responses: {
    204: { description: "The task was deleted permanently" },
    400: problemResponse("An invalid task id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const RestoreTaskJson = z
  .strictObject({ deletion_token: z.string().min(1).max(200).optional() })
  .openapi("RestoreTask");

const restoreTaskRoute = createRoute({
  method: "post",
  path: "/tasks/{id}/restore",
  summary: "Restore a deleted task and its sessions",
  request: {
    params: TaskParams,
    body: { required: false, content: { "application/json": { schema: RestoreTaskJson } } },
  },
  responses: {
    200: taskResponse("The restored task"),
    400: problemResponse("An invalid task id or restore input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    409: problemResponse(
      "The task is not deleted, the token does not match, or a session is active",
    ),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

export function tasksRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  routes.use("/tasks", async (c, next) => {
    if (c.req.method === "POST") {
      const type = mediaType(c.req.header("content-type"));
      if (type !== "application/json") {
        throw new HTTPException(400, { message: "Send the task as application/json" });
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
  routes.use("/tasks/:id", async (c, next) => {
    if (c.req.method === "PATCH") {
      const type = mediaType(c.req.header("content-type"));
      if (type !== "application/json") {
        throw new HTTPException(400, { message: "Send the task changes as application/json" });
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
  routes.use("/tasks/:id/restore", async (c, next) => {
    if (c.req.method === "POST") {
      requireJsonBody(c, "Send the restore as application/json", { optional: true });
    }
    await next();
  });
  return routes
    .openapi(createTaskRoute, async (c) => {
      const body = c.req.valid("json");
      const position = toPosition(body.position);
      const plannedFor = body.planned_for ?? null;
      if (position !== undefined && plannedFor === null) {
        throw new HTTPException(400, { message: "position requires planned_for" });
      }
      const { repo, clock, ids } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      refusePastDay(plannedFor, workspaceDay(clock.now(), workspace));
      const result = await repo.createTask(
        workspace,
        {
          id: body.id?.toLowerCase() ?? ids.next(),
          title: body.title,
          description: body.description ?? null,
          firstStep: body.first_step ?? null,
          status: body.status,
          trigger: body.trigger ?? null,
          deadline: body.deadline ?? null,
          plannedFor,
          ...(position === undefined ? {} : { position }),
        },
        clock.now(),
      );
      if (result.kind === "missing-step") {
        throw new HTTPException(400, { message: "first_step is required for a task created open" });
      }
      if (result.kind === "planned-draft") {
        throw new HTTPException(400, { message: "a draft cannot be planned for a day" });
      }
      if (result.kind === "missing-reference") {
        throw new HTTPException(404, { message: "The task to position against does not exist" });
      }
      if (result.kind === "invalid-position") {
        throw new HTTPException(409, { message: "The task cannot be positioned there" });
      }
      if (result.kind === "tombstone") {
        throw new HTTPException(409, { message: "The task id was permanently deleted" });
      }
      return c.json(toTask(result.details), result.created ? 201 : 200);
    })
    .openapi(plannedDaysRoute, async (c) => {
      const { from, to } = c.req.valid("query");
      if (from > to) {
        throw new HTTPException(400, { message: "from must not be after to" });
      }
      if (daysBetween(from, to) + 1 > MAX_PLANNED_RANGE_DAYS) {
        throw new HTTPException(400, {
          message: `The range must cover at most ${MAX_PLANNED_RANGE_DAYS} days`,
        });
      }
      const { repo } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const days = await repo.plannedDays(workspace.id, from, to);
      return c.json({ days }, 200);
    })
    .openapi(listTasksRoute, async (c) => {
      const query = c.req.valid("query");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const after =
        query.cursor === undefined || query.cursor === ""
          ? undefined
          : decodeCursor(query.view, query.cursor);
      const rows = await repo.listTasks(workspace.id, {
        view: query.view,
        // Resolved once for the whole request, so one listing cannot straddle a day boundary.
        date: query.date ?? workspaceDay(clock.now(), workspace),
        includeDeleted: query.deleted === "true",
        limit: query.limit + 1,
        ...(after === undefined ? {} : { after }),
      });
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      const nextCursor =
        rows.length > query.limit && last !== undefined
          ? encodeCursor(query.view, last.task)
          : null;
      return c.json({ tasks: page.map(toTask), next_cursor: nextCursor }, 200);
    })
    .openapi(getTaskRoute, async (c) => {
      const query = c.req.valid("query");
      const task = await c.var.adapters.repo.getTask(
        c.var.workspaceId,
        c.req.param("id").toLowerCase(),
        query.deleted === "true",
      );
      if (task === null) {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      return c.json(toTask(task), 200);
    })
    .openapi(updateTaskRoute, async (c) => {
      const body = c.req.valid("json");
      const changes: TaskChanges = {};
      if (body.title !== undefined) changes.title = body.title;
      if (body.description !== undefined) changes.description = body.description;
      if (body.trigger !== undefined) changes.trigger = body.trigger;
      if (body.deadline !== undefined) changes.deadline = body.deadline;
      if (body.planned_for !== undefined) changes.plannedFor = body.planned_for;
      const position = toPosition(body.position);
      if (position !== undefined) changes.position = position;
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      refusePastDay(body.planned_for, workspaceDay(clock.now(), workspace));
      const result = await repo.updateTask(
        workspace,
        c.req.param("id").toLowerCase(),
        changes,
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind === "conflict") {
        throw new HTTPException(409, {
          message: "The task cannot be changed in its current status",
        });
      }
      if (result.kind === "missing-reference") {
        throw new HTTPException(404, { message: "The task to position against does not exist" });
      }
      if (result.kind === "invalid-position") {
        throw new HTTPException(409, { message: "The task cannot be positioned there" });
      }
      return c.json(toTask(result.details), 200);
    })
    .openapi(completeTaskRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.changeTaskStatus(
        workspace,
        c.req.param("id").toLowerCase(),
        "complete",
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind !== "ok") {
        throw new HTTPException(409, {
          message: "The task cannot be completed from its current status",
        });
      }
      return c.json(toTask(result.details), 200);
    })
    .openapi(dropTaskRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.changeTaskStatus(
        workspace,
        c.req.param("id").toLowerCase(),
        "drop",
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind !== "ok") {
        throw new HTTPException(409, {
          message: "The task cannot be dropped from its current status",
        });
      }
      return c.json(toTask(result.details), 200);
    })
    .openapi(reopenTaskRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.changeTaskStatus(
        workspace,
        c.req.param("id").toLowerCase(),
        "reopen",
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind !== "ok") {
        throw new HTTPException(409, {
          message: "The task cannot be reopened from its current status",
        });
      }
      return c.json(toTask(result.details), 200);
    })
    .openapi(promoteTaskRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.changeTaskStatus(
        workspace,
        c.req.param("id").toLowerCase(),
        "promote",
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind !== "ok") {
        throw new HTTPException(409, {
          message: "The task is not a draft, or has no step to start on",
        });
      }
      return c.json(toTask(result.details), 200);
    })
    .openapi(deleteTaskRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.deleteTask(workspace, c.req.param("id").toLowerCase(), clock.now());
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      return c.body(null, 204);
    })
    .openapi(purgeTaskRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.deleteTaskPermanently(
        workspace,
        c.req.param("id").toLowerCase(),
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      return c.body(null, 204);
    })
    .openapi(restoreTaskRoute, async (c) => {
      const body = c.req.valid("json");
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.restoreTask(
        workspace,
        c.req.param("id").toLowerCase(),
        body?.deletion_token ?? null,
        clock.now(),
      );
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind === "not-deleted") {
        throw new HTTPException(409, { message: "The task is not deleted" });
      }
      if (result.kind === "token-mismatch") {
        throw new HTTPException(409, { message: "The deletion token does not match" });
      }
      if (result.kind === "active-session") {
        throw new HTTPException(409, {
          message: "Restoring the task would create a second active session",
        });
      }
      if (result.kind !== "ok") {
        throw new HTTPException(409, { message: "The task cannot be restored" });
      }
      return c.json(toTask(result.record), 200);
    });
}
