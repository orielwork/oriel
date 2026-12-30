import type { AppEnv } from "@api/http/env";
import { problemResponse } from "@api/http/problem";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Workspace } from "@oriel/core";
import { HTTPException } from "hono/http-exception";

const EmptiedJson = z
  .object({
    captures: z.int(),
    tasks: z.int(),
    sessions: z.int(),
  })
  .openapi("TrashEmptied");

function workspaceOrThrow(workspace: Workspace | null): Workspace {
  if (workspace === null) {
    throw new HTTPException(404, { message: "The workspace no longer exists" });
  }
  return workspace;
}

// One route rather than one per kind, because the trash is one place and a half-emptied trash
// is not a state worth being able to reach. It takes no cut-off: clearing Processed bounds a
// working list you are still reading, where this one is the set already chosen for discarding.
const emptyTrashRoute = createRoute({
  method: "post",
  path: "/trash/empty",
  summary: "Delete everything in the trash permanently",
  responses: {
    200: {
      description:
        "How many records went for good. A deleted task's sessions go with it, so they are counted in sessions as well",
      content: { "application/json": { schema: EmptiedJson } },
    },
    401: problemResponse("Missing or invalid token"),
    403: problemResponse("Address not allowed"),
    404: problemResponse("The workspace no longer exists"),
    429: problemResponse("Too many requests"),
    504: problemResponse("Request timed out"),
  },
});

export function trashRoutes() {
  const routes = new OpenAPIHono<AppEnv>();
  return routes.openapi(emptyTrashRoute, async (c) => {
    const { repo, clock } = c.var.adapters;
    const workspace = workspaceOrThrow(await repo.workspace(c.var.workspaceId));
    const emptied = await repo.emptyTrash(workspace, clock.now());
    return c.json(emptied, 200);
  });
}
