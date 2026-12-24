import { mediaType } from "@api/http/content-type";
import type { AppEnv } from "@api/http/env";
import { problemResponse } from "@api/http/problem";
import { TaskJson, TaskText, toTask } from "@api/task-json";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Step, StepChanges, StepMutation, StepPosition, Workspace } from "@oriel/core";
import type { MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";

const StepPositionJson = z
  .union([
    z.literal("end"),
    z.strictObject({ before: z.uuid({ version: "v7" }) }),
    z.strictObject({ after: z.uuid({ version: "v7" }) }),
  ])
  .openapi("StepPosition");

const StepJson = z
  .object({
    id: z.string(),
    task_id: z.string(),
    content: z.string(),
    rank: z.string(),
    completed_at: z.int().nullable(),
    created_at: z.int(),
    updated_at: z.int(),
  })
  .openapi("Step");

const StepDetailJson = z
  .object({
    step: StepJson,
    task: TaskJson.openapi({
      description: "The step's task, whose next_action and status a step change can move",
    }),
  })
  .openapi("StepDetail");

const StepListJson = z.object({ steps: z.array(StepJson) }).openapi("StepList");

const NewStepJson = z
  .strictObject({
    content: TaskText,
    position: StepPositionJson.optional(),
  })
  .openapi("NewStep");

const StepChangesJson = z
  .strictObject({
    content: TaskText.optional(),
    position: StepPositionJson.optional(),
  })
  .openapi("StepChanges");

const TaskParams = z.object({ id: z.uuid({ version: "v7" }) });

const StepParams = z.object({
  id: z.uuid({ version: "v7" }),
  step_id: z.uuid({ version: "v7" }),
});

const DeletedQuery = z.object({ deleted: z.enum(["true", "false"]).optional() });

const stepResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: StepDetailJson } },
});

function toStep(step: Step): z.infer<typeof StepJson> {
  return {
    id: step.id,
    task_id: step.taskId,
    content: step.content,
    rank: step.rank,
    completed_at: step.completedAt,
    created_at: step.createdAt,
    updated_at: step.updatedAt,
  };
}

function toPosition(value: z.infer<typeof StepPositionJson> | undefined): StepPosition | undefined {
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

function detailOrThrow(result: StepMutation): z.infer<typeof StepDetailJson> {
  if (result.kind === "missing-task") {
    throw new HTTPException(404, { message: "The task does not exist" });
  }
  if (result.kind === "missing") {
    throw new HTTPException(404, { message: "The step does not exist" });
  }
  if (result.kind === "missing-reference") {
    throw new HTTPException(404, { message: "The step to position against does not exist" });
  }
  if (result.kind === "invalid-position") {
    throw new HTTPException(409, { message: "The step cannot be positioned there" });
  }
  return { step: toStep(result.step), task: toTask(result.details) };
}

const jsonBody =
  (message: string): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const type = mediaType(c.req.header("content-type"));
    if (type !== "application/json") {
      throw new HTTPException(400, { message });
    }
    const current = c.req.header("content-type");
    if (current !== undefined && current !== type) {
      const headers = new Headers(c.req.raw.headers);
      headers.set("content-type", type);
      c.req.raw = new Request(c.req.raw, { headers });
    }
    await next();
  };

const addStepRoute = createRoute({
  method: "post",
  path: "/tasks/{id}/steps",
  summary: "Add a step to a task",
  request: {
    params: TaskParams,
    body: { required: true, content: { "application/json": { schema: NewStepJson } } },
  },
  responses: {
    201: stepResponse("The added step, with the task it belongs to"),
    400: problemResponse("Invalid step input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task, or the step to position against, does not exist"),
    409: problemResponse("The step cannot be positioned there"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const listStepsRoute = createRoute({
  method: "get",
  path: "/tasks/{id}/steps",
  summary: "List a task's steps in order",
  request: { params: TaskParams, query: DeletedQuery },
  responses: {
    200: {
      description: "The task's steps, by rank",
      content: { "application/json": { schema: StepListJson } },
    },
    400: problemResponse("An invalid task id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const updateStepRoute = createRoute({
  method: "patch",
  path: "/tasks/{id}/steps/{step_id}",
  summary: "Edit or reorder a step",
  request: {
    params: StepParams,
    body: { required: true, content: { "application/json": { schema: StepChangesJson } } },
  },
  responses: {
    200: stepResponse("The edited step, with the task it belongs to"),
    400: problemResponse("Invalid step input"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task, the step, or the step to position against, does not exist"),
    409: problemResponse("The step cannot be positioned there"),
    413: problemResponse("Request body too large"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const deleteStepRoute = createRoute({
  method: "delete",
  path: "/tasks/{id}/steps/{step_id}",
  summary: "Remove a step",
  request: { params: StepParams },
  responses: {
    204: { description: "The step was removed" },
    400: problemResponse("An invalid task or step id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task or the step does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const completeStepRoute = createRoute({
  method: "post",
  path: "/tasks/{id}/steps/{step_id}/complete",
  summary: "Complete a step",
  request: { params: StepParams },
  responses: {
    200: stepResponse("The completed step, with its task left for the user to finish"),
    400: problemResponse("An invalid task or step id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task or the step does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

const uncompleteStepRoute = createRoute({
  method: "post",
  path: "/tasks/{id}/steps/{step_id}/uncomplete",
  summary: "Uncomplete a step",
  request: { params: StepParams },
  responses: {
    200: stepResponse("The reopened step, with the task it belongs to"),
    400: problemResponse("An invalid task or step id"),
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The task or the step does not exist"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

export function stepsRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  routes.on("POST", "/tasks/:id/steps", jsonBody("Send the step as application/json"));
  routes.on(
    "PATCH",
    "/tasks/:id/steps/:step_id",
    jsonBody("Send the step changes as application/json"),
  );
  return routes
    .openapi(addStepRoute, async (c) => {
      const body = c.req.valid("json");
      const position = toPosition(body.position);
      const { repo, clock, ids } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.addStep(
        workspace,
        c.req.param("id").toLowerCase(),
        {
          id: ids.next(),
          content: body.content,
          ...(position === undefined ? {} : { position }),
        },
        clock.now(),
      );
      return c.json(detailOrThrow(result), 201);
    })
    .openapi(listStepsRoute, async (c) => {
      const query = c.req.valid("query");
      const details = await c.var.adapters.repo.getTask(
        c.var.workspaceId,
        c.req.param("id").toLowerCase(),
        query.deleted === "true",
      );
      if (details === null) {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      return c.json({ steps: details.steps.map(toStep) }, 200);
    })
    .openapi(updateStepRoute, async (c) => {
      const body = c.req.valid("json");
      const changes: StepChanges = {};
      if (body.content !== undefined) changes.content = body.content;
      const position = toPosition(body.position);
      if (position !== undefined) changes.position = position;
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.updateStep(
        workspace,
        c.req.param("id").toLowerCase(),
        c.req.param("step_id").toLowerCase(),
        changes,
        clock.now(),
      );
      return c.json(detailOrThrow(result), 200);
    })
    .openapi(deleteStepRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.deleteStep(
        workspace,
        c.req.param("id").toLowerCase(),
        c.req.param("step_id").toLowerCase(),
        clock.now(),
      );
      if (result.kind === "missing-task") {
        throw new HTTPException(404, { message: "The task does not exist" });
      }
      if (result.kind === "missing") {
        throw new HTTPException(404, { message: "The step does not exist" });
      }
      return c.body(null, 204);
    })
    .openapi(completeStepRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.setStepCompletion(
        workspace,
        c.req.param("id").toLowerCase(),
        c.req.param("step_id").toLowerCase(),
        true,
        clock.now(),
      );
      return c.json(detailOrThrow(result), 200);
    })
    .openapi(uncompleteStepRoute, async (c) => {
      const { repo, clock } = c.var.adapters;
      const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
      const result = await repo.setStepCompletion(
        workspace,
        c.req.param("id").toLowerCase(),
        c.req.param("step_id").toLowerCase(),
        false,
        clock.now(),
      );
      return c.json(detailOrThrow(result), 200);
    });
}
