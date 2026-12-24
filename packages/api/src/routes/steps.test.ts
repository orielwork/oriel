import { createApp } from "@api/app";
import { authorized, TEST_NOW, testAdapters } from "@api/testing";
import { beforeEach, describe, expect, it } from "vitest";

const MISSING_ID = "0193c0de-0000-7000-8000-0000000000bb";

let app: ReturnType<typeof createApp>;
let now: number;

beforeEach(async () => {
  now = TEST_NOW;
  const adapters = await testAdapters();
  adapters.clock = { now: () => now };
  app = createApp(adapters);
});

const jsonRequest = (path: string, method: string, body: unknown) =>
  app.request(
    path,
    authorized({
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

type Json = Record<string, unknown>;

async function createTask(body: Record<string, unknown> = {}): Promise<Json & { id: string }> {
  const res = await jsonRequest("/v1/tasks", "POST", {
    title: "Task",
    first_step: "Start",
    ...body,
  });
  if (res.status !== 201) {
    throw new Error(`Creating a task failed with ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as Json & { id: string };
}

async function addStep(taskId: string, body: Record<string, unknown>): Promise<Json> {
  const res = await jsonRequest(`/v1/tasks/${taskId}/steps`, "POST", body);
  if (res.status !== 201) {
    throw new Error(`Adding a step failed with ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as Json;
}

async function listSteps(taskId: string, query = ""): Promise<Json[]> {
  const res = await app.request(`/v1/tasks/${taskId}/steps${query}`, authorized());
  if (res.status !== 200) {
    throw new Error(`Listing steps failed with ${res.status}: ${await res.text()}`);
  }
  return ((await res.json()) as { steps: Json[] }).steps;
}

const contents = (steps: Json[]) => steps.map((step) => step.content);

const stepOf = (detail: Json) => detail.step as Json;
const taskOf = (detail: Json) => detail.task as Json;

const stepAction = (taskId: string, stepId: string, action: "complete" | "uncomplete") =>
  app.request(`/v1/tasks/${taskId}/steps/${stepId}/${action}`, authorized({ method: "POST" }));

describe("POST /v1/tasks/{id}/steps", () => {
  it("adds a step at the end and answers with the step and its task", async () => {
    const task = await createTask();
    now = TEST_NOW + 1000;

    const detail = await addStep(task.id, { content: "Then this" });

    expect(stepOf(detail)).toMatchObject({
      task_id: task.id,
      content: "Then this",
      completed_at: null,
      created_at: TEST_NOW + 1000,
    });
    expect(taskOf(detail)).toMatchObject({ id: task.id, next_action: "Start" });
    expect(contents(await listSteps(task.id))).toEqual(["Start", "Then this"]);
  });

  it("places a step before and after another", async () => {
    const task = await createTask();
    const first = (await listSteps(task.id))[0] as Json;

    await addStep(task.id, { content: "Before", position: { before: first.id } });
    await addStep(task.id, { content: "After", position: { after: first.id } });

    expect(contents(await listSteps(task.id))).toEqual(["Before", "Start", "After"]);
    expect(taskOf(await addStep(task.id, { content: "Last", position: "end" }))).toMatchObject({
      next_action: "Before",
    });
  });

  it("reopens a done task that gains a step", async () => {
    const task = await createTask({ status: "done" });
    expect(task).toMatchObject({ status: "done", next_action: null });

    const detail = await addStep(task.id, { content: "One more thing" });

    expect(taskOf(detail)).toMatchObject({
      status: "open",
      completed_at: null,
      next_action: "One more thing",
    });
  });

  it("answers 404 for a task that does not exist and 400 for blank content", async () => {
    const task = await createTask();

    const missing = await jsonRequest(`/v1/tasks/${MISSING_ID}/steps`, "POST", { content: "Step" });
    expect(missing.status).toBe(404);

    const blank = await jsonRequest(`/v1/tasks/${task.id}/steps`, "POST", { content: "  " });
    expect(blank.status).toBe(400);
  });

  it("refuses content spanning more than one line, wherever a step is written", async () => {
    const task = await createTask();
    const step = (await listSteps(task.id))[0] as Json;

    const added = await jsonRequest(`/v1/tasks/${task.id}/steps`, "POST", {
      content: "First\nSecond",
    });
    expect(added.status).toBe(400);

    const edited = await jsonRequest(`/v1/tasks/${task.id}/steps/${step.id}`, "PATCH", {
      content: "First\r\nSecond",
    });
    expect(edited.status).toBe(400);

    const viaTask = await jsonRequest("/v1/tasks", "POST", {
      title: "Task",
      first_step: "First\nSecond",
    });
    expect(viaTask.status).toBe(400);
  });

  it("answers 404 or 409 for a missing or ineligible position target", async () => {
    const task = await createTask();
    const other = await createTask();
    const otherStep = (await listSteps(other.id))[0] as Json;

    const missing = await jsonRequest(`/v1/tasks/${task.id}/steps`, "POST", {
      content: "Step",
      position: { before: MISSING_ID },
    });
    expect(missing.status).toBe(404);

    const elsewhere = await jsonRequest(`/v1/tasks/${task.id}/steps`, "POST", {
      content: "Step",
      position: { after: otherStep.id },
    });
    expect(elsewhere.status).toBe(409);
  });

  it("accepts a JSON content type with parameters", async () => {
    const task = await createTask();

    const res = await app.request(
      `/v1/tasks/${task.id}/steps`,
      authorized({
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify({ content: "Step" }),
      }),
    );

    expect(res.status).toBe(201);
  });

  it("requires a JSON content type", async () => {
    const task = await createTask();

    const res = await app.request(
      `/v1/tasks/${task.id}/steps`,
      authorized({
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ content: "Step" }),
      }),
    );

    expect(res.status).toBe(400);
  });
});

describe("GET /v1/tasks/{id}/steps", () => {
  it("lists a task's steps by rank and answers 404 for an unknown task", async () => {
    const task = await createTask();
    await addStep(task.id, { content: "Then this" });

    expect(contents(await listSteps(task.id))).toEqual(["Start", "Then this"]);
    const missing = await app.request(`/v1/tasks/${MISSING_ID}/steps`, authorized());
    expect(missing.status).toBe(404);
  });

  it("reads a deleted task's steps only with deleted=true", async () => {
    const task = await createTask();
    await app.request(`/v1/tasks/${task.id}`, authorized({ method: "DELETE" }));

    const hidden = await app.request(`/v1/tasks/${task.id}/steps`, authorized());
    expect(hidden.status).toBe(404);
    expect(contents(await listSteps(task.id, "?deleted=true"))).toEqual(["Start"]);
  });
});

describe("PATCH /v1/tasks/{id}/steps/{step_id}", () => {
  it("edits content and reorders by position intent", async () => {
    const task = await createTask();
    const first = (await listSteps(task.id))[0] as Json;
    const second = stepOf(await addStep(task.id, { content: "Second" }));

    const res = await jsonRequest(`/v1/tasks/${task.id}/steps/${second.id}`, "PATCH", {
      content: "Second, edited",
      position: { before: first.id },
    });

    expect(res.status).toBe(200);
    expect(stepOf((await res.json()) as Json)).toMatchObject({ content: "Second, edited" });
    expect(contents(await listSteps(task.id))).toEqual(["Second, edited", "Start"]);
  });

  it("answers 404 for a step the task does not have", async () => {
    const task = await createTask();
    const other = await createTask();
    const otherStep = (await listSteps(other.id))[0] as Json;

    const res = await jsonRequest(`/v1/tasks/${task.id}/steps/${otherStep.id}`, "PATCH", {
      content: "Step",
    });

    expect(res.status).toBe(404);
  });

  it("requires a JSON content type", async () => {
    const task = await createTask();
    const step = (await listSteps(task.id))[0] as Json;

    const res = await app.request(
      `/v1/tasks/${task.id}/steps/${step.id}`,
      authorized({
        method: "PATCH",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ content: "Step" }),
      }),
    );

    expect(res.status).toBe(400);
  });
});

describe("POST /v1/tasks/{id}/steps/{step_id}/complete and /uncomplete", () => {
  it("completes the last step without completing the task", async () => {
    const task = await createTask({ planned_for: "2026-12-19" });
    const step = (await listSteps(task.id))[0] as Json;
    now = TEST_NOW + 1000;

    const res = await stepAction(task.id, String(step.id), "complete");

    expect(res.status).toBe(200);
    const detail = (await res.json()) as Json;
    expect(stepOf(detail)).toMatchObject({ completed_at: TEST_NOW + 1000 });
    expect(taskOf(detail)).toMatchObject({
      status: "open",
      completed_at: null,
      next_action: null,
      planned_for: "2026-12-19",
    });
  });

  it("moves the next action on as each step is completed", async () => {
    const task = await createTask();
    await addStep(task.id, { content: "Then this" });
    const first = (await listSteps(task.id))[0] as Json;

    const completed = await stepAction(task.id, String(first.id), "complete");
    expect(taskOf((await completed.json()) as Json)).toMatchObject({ next_action: "Then this" });

    const undone = (await (
      await stepAction(task.id, String(first.id), "uncomplete")
    ).json()) as Json;
    expect(stepOf(undone)).toMatchObject({ completed_at: null });
    expect(taskOf(undone)).toMatchObject({ next_action: "Start" });
  });

  it("answers 404 for a step or a task that does not exist", async () => {
    const task = await createTask();
    const step = (await listSteps(task.id))[0] as Json;

    expect((await stepAction(task.id, MISSING_ID, "complete")).status).toBe(404);
    expect((await stepAction(MISSING_ID, String(step.id), "complete")).status).toBe(404);
  });
});

describe("DELETE /v1/tasks/{id}/steps/{step_id}", () => {
  it("removes a step and answers 404 once it is gone", async () => {
    const task = await createTask();
    await addStep(task.id, { content: "Then this" });
    const first = (await listSteps(task.id))[0] as Json;
    const path = `/v1/tasks/${task.id}/steps/${first.id}`;

    const removed = await app.request(path, authorized({ method: "DELETE" }));
    expect(removed.status).toBe(204);
    expect(contents(await listSteps(task.id))).toEqual(["Then this"]);

    const again = await app.request(path, authorized({ method: "DELETE" }));
    expect(again.status).toBe(404);
  });

  it("leaves an open task open when its last step is removed", async () => {
    const task = await createTask();
    const step = (await listSteps(task.id))[0] as Json;

    await app.request(`/v1/tasks/${task.id}/steps/${step.id}`, authorized({ method: "DELETE" }));

    const res = await app.request(`/v1/tasks/${task.id}`, authorized());
    expect(await res.json()).toMatchObject({ status: "open", next_action: null });
  });
});
