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
  if (wanted.status === "open" && task.status === "draft") {
    await send(api.POST("/v1/tasks/{id}/promote", { params: { path } }), refused);
  }
}

async function writeFirstStep(id: string, content: string, refused: string): Promise<void> {
  const { steps } = await receive(
    api.GET("/v1/tasks/{id}/steps", { params: { path: { id } } }),
    refused,
  );
  const first = steps.find((step) => step.completed_at === null);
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
 * landed is a second copy. One that has been opened since is somebody's work, and stays.
 */
export async function trashLandedCopy(id: string): Promise<void> {
  const path = { id };
  const { data: task } = await api.GET("/v1/tasks/{id}", { params: { path } });
  if (task !== undefined && task.deleted_at === null && task.status !== "open") {
    await api.DELETE("/v1/tasks/{id}", { params: { path } });
  }
}
