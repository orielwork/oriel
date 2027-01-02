import { api } from "@/api/client";
import type { components } from "@/api/schema";
import { receive, send } from "@/api/send";

type NewTask = components["schemas"]["NewTask"] & { id: string };
type TaskChanges = components["schemas"]["TaskChanges"];

/**
 * Creates a task under an id the form keeps across attempts. A 200 means an earlier attempt landed
 * and only its reply was lost, and the server answers with that task as it was first sent, so what
 * has been written since is brought over to it.
 */
export async function saveTask(wanted: NewTask, refused: string): Promise<void> {
  let status = 0;
  const task = await receive(
    api.POST("/v1/tasks", { body: wanted }).then((answer) => {
      status = answer.response.status;
      return answer;
    }),
    refused,
  );
  if (status !== 200) {
    return;
  }

  // Neither can be turned into the other from here, so saying it was saved as asked would be untrue.
  if (wanted.status === "done" && task.status !== "done") {
    throw new Error("An earlier try already saved this task, but not as done. Look in Drafts.");
  }
  if (wanted.status !== "done" && task.status === "done") {
    throw new Error("An earlier try already recorded this task as done. Look in Done.");
  }

  const path = { id: task.id };
  if (task.deleted_at !== null) {
    await send(api.POST("/v1/tasks/{id}/restore", { params: { path }, body: {} }), refused);
  }

  const description = wanted.description ?? null;
  const deadline = wanted.deadline ?? null;
  const changes: TaskChanges = {
    ...(wanted.title === task.title ? {} : { title: wanted.title }),
    ...(description === task.description ? {} : { description }),
    ...(deadline === task.deadline ? {} : { deadline }),
  };
  if (Object.keys(changes).length > 0) {
    await send(api.PATCH("/v1/tasks/{id}", { params: { path }, body: changes }), refused);
  }

  if (wanted.first_step !== undefined && wanted.first_step !== task.next_action) {
    await writeFirstStep(task.id, wanted.first_step, refused);
  }
  if (wanted.first_step === undefined && task.next_action !== null && task.status === "draft") {
    await removeFirstStep(task.id, refused);
  }
  if (wanted.status === "open" && task.status === "draft") {
    await send(api.POST("/v1/tasks/{id}/promote", { params: { path } }), refused);
  }
}

async function firstStep(id: string, refused: string) {
  const { steps } = await receive(
    api.GET("/v1/tasks/{id}/steps", { params: { path: { id } } }),
    refused,
  );
  return steps.find((step) => step.completed_at === null);
}

async function removeFirstStep(id: string, refused: string): Promise<void> {
  const first = await firstStep(id, refused);
  if (first !== undefined) {
    await send(
      api.DELETE("/v1/tasks/{id}/steps/{step_id}", {
        params: { path: { id, step_id: first.id } },
      }),
      refused,
    );
  }
}

async function writeFirstStep(id: string, content: string, refused: string): Promise<void> {
  const first = await firstStep(id, refused);
  await send(
    first === undefined
      ? api.POST("/v1/tasks/{id}/steps", { params: { path: { id } }, body: { content } })
      : api.PATCH("/v1/tasks/{id}/steps/{step_id}", {
          params: { path: { id, step_id: first.id } },
          body: { content },
        }),
    refused,
  );
}

/**
 * Processing a capture makes its own tasks, so a draft of the same work that turns out to have
 * landed is a second copy. One that has been opened, finished or dropped since is somebody's work,
 * and stays. Most attempts never landed, and then there is nothing to find.
 */
export async function trashLandedCopy(id: string, sentAsDone: boolean): Promise<void> {
  const refused = "The earlier copy was not removed.";
  const path = { id };
  const found = await api.GET("/v1/tasks/{id}", { params: { path } });
  if (found.response.status === 404) {
    return;
  }
  const task = await receive(Promise.resolve(found), refused);
  const untouched = task.status === "draft" || (sentAsDone && task.status === "done");
  if (task.deleted_at === null && untouched) {
    await send(api.DELETE("/v1/tasks/{id}", { params: { path } }), refused);
  }
}
