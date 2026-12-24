import { createApp } from "@api/app";
import { authorized, TEST_NOW, testAdapters } from "@api/testing";
import { activityEvents } from "@oriel/db/schema";
import { beforeEach, describe, expect, it } from "vitest";

const TODAY = "2026-12-19";
const TOMORROW = "2026-12-20";
const MISSING_TASK = "0193c0de-0000-7000-8000-000000000999";

let app: ReturnType<typeof createApp>;
let adapters: Awaited<ReturnType<typeof testAdapters>>;
let now: number;

beforeEach(async () => {
  now = TEST_NOW;
  adapters = await testAdapters();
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

const createTask = (body: Record<string, unknown>) =>
  jsonRequest("/v1/tasks", "POST", { first_step: "Start", ...body });

async function createdTask(
  body: Record<string, unknown>,
): Promise<Record<string, unknown> & { id: string }> {
  const res = await createTask(body);
  if (res.status !== 201) {
    throw new Error(`Creating a task failed with ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown> & { id: string };
}

async function capturedText(text: string): Promise<{ id: string }> {
  const res = await jsonRequest("/v1/captures", "POST", { text });
  if (res.status !== 201) {
    throw new Error(`Capturing failed with ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as { id: string };
}

const closeDay = (body?: unknown) =>
  body === undefined
    ? app.request("/v1/close", authorized({ method: "POST" }))
    : jsonRequest("/v1/close", "POST", body);

const stats = (from: string, to: string) =>
  app.request(`/v1/stats?from=${from}&to=${to}`, authorized());

describe("POST /v1/close", () => {
  it("closes an empty day when no body is sent", async () => {
    const res = await closeDay();

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      day: TODAY,
      tasks_planned: 0,
      tasks_carried: 0,
      tasks_returned: 0,
    });
  });

  it("carries named tasks, returns the rest and snapshots every task assigned to the day", async () => {
    const carried = await createdTask({
      title: "Carried",
      trigger: "after lunch",
      planned_for: TODAY,
    });
    const returned = await createdTask({ title: "Returned", planned_for: TODAY });
    const done = await createdTask({ title: "Done", planned_for: TODAY });
    await app.request(`/v1/tasks/${done.id}/complete`, authorized({ method: "POST" }));

    const res = await closeDay({
      tasks: [{ id: carried.id, planned_for: TOMORROW }],
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      day: TODAY,
      tasks_planned: 3,
      tasks_carried: 1,
      tasks_returned: 1,
    });
    const carriedAfter = await app.request(`/v1/tasks/${carried.id}`, authorized());
    await expect(carriedAfter.json()).resolves.toMatchObject({
      planned_for: TOMORROW,
      rank: expect.any(String),
      trigger: "after lunch",
      times_carried: 1,
    });
    const returnedAfter = await app.request(`/v1/tasks/${returned.id}`, authorized());
    await expect(returnedAfter.json()).resolves.toMatchObject({
      planned_for: null,
      rank: null,
      trigger: null,
      times_carried: 0,
    });
  });

  it("refuses a missing task, a task from another day and a date that is not later", async () => {
    const today = await createdTask({ title: "Today", planned_for: TODAY });
    const tomorrow = await createdTask({ title: "Tomorrow", planned_for: TOMORROW });

    const missing = await closeDay({
      tasks: [{ id: MISSING_TASK, planned_for: TOMORROW }],
    });
    expect(missing.status).toBe(404);

    const otherDay = await closeDay({
      tasks: [{ id: tomorrow.id, planned_for: "2026-12-21" }],
    });
    expect(otherDay.status).toBe(409);

    const sameDay = await closeDay({
      tasks: [{ id: today.id, planned_for: TODAY }],
    });
    expect(sameDay.status).toBe(400);
  });

  it("refuses duplicate task ids", async () => {
    const task = await createdTask({ title: "Once", planned_for: TODAY });

    const res = await closeDay({
      tasks: [
        { id: task.id, planned_for: TOMORROW },
        { id: task.id.toUpperCase(), planned_for: "2026-12-21" },
      ],
    });

    expect(res.status).toBe(400);
  });

  it("refuses a close body without a JSON content type", async () => {
    const res = await app.request(
      "/v1/close",
      authorized({ method: "POST", body: new Uint8Array([123, 125]) }),
    );

    expect(res.status).toBe(400);
  });
});

describe("the activity endpoints", () => {
  it("no longer serves the sweep and review endpoints", async () => {
    const sweep = await app.request("/v1/sweep", authorized({ method: "POST" }));
    expect(sweep.status).toBe(404);
    const review = await app.request("/v1/review", authorized({ method: "POST" }));
    expect(review.status).toBe(404);
  });

  it("marks the day swept from a processed capture, not from a recorded sweep", async () => {
    const capture = await capturedText("Book the dentist");

    const beforeProcessing = await stats(TODAY, TODAY);
    await expect(beforeProcessing.json()).resolves.toMatchObject({
      stats: [
        {
          day: TODAY,
          captures_processed: 0,
          swept: false,
          closed: false,
          tasks_planned: null,
          tasks_carried: null,
          tasks_returned: null,
        },
      ],
    });

    const processed = await jsonRequest(`/v1/captures/${capture.id}/process`, "POST", {});
    expect(processed.status).toBe(200);
    const events = await adapters.db.select().from(activityEvents);
    expect(events.map((event) => event.type)).toEqual(["capture_captured", "capture_processed"]);

    await closeDay();
    const afterClose = await stats(TODAY, TODAY);
    await expect(afterClose.json()).resolves.toMatchObject({
      stats: [
        {
          day: TODAY,
          captures_processed: 1,
          swept: true,
          closed: true,
          tasks_planned: 0,
          tasks_carried: 0,
          tasks_returned: 0,
        },
      ],
    });
  });

  it("returns one rebuilt row per day and refuses a backwards range", async () => {
    const res = await stats(TODAY, TOMORROW);

    expect(res.status).toBe(200);
    const body = (await res.json()) as { stats: Array<{ day: string }> };
    expect(body.stats.map((row) => row.day)).toEqual([TODAY, TOMORROW]);

    const backwards = await stats(TOMORROW, TODAY);
    expect(backwards.status).toBe(400);

    const missing = await app.request("/v1/stats", authorized());
    expect(missing.status).toBe(400);
  });

  it("erases the activity history but leaves tasks in place", async () => {
    const task = await createdTask({ title: "Keep me", planned_for: TODAY });
    await closeDay();
    await stats(TODAY, TODAY);

    const erased = await app.request("/v1/activity", authorized({ method: "DELETE" }));
    expect(erased.status).toBe(204);

    const rebuilt = await stats(TODAY, TODAY);
    await expect(rebuilt.json()).resolves.toMatchObject({
      stats: [
        {
          day: TODAY,
          captures_captured: 0,
          tasks_planned: null,
          tasks_carried: null,
          tasks_returned: null,
          swept: false,
          closed: false,
        },
      ],
    });
    const stillThere = await app.request(`/v1/tasks/${task.id}`, authorized());
    expect(stillThere.status).toBe(200);
  });
});
