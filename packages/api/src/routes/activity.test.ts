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

const closePreview = () => app.request("/v1/close", authorized());

describe("GET /v1/close", () => {
  it("answers for a day with nothing in it", async () => {
    const res = await closePreview();

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      day: TODAY,
      tasks_planned: 0,
      tasks_done: 0,
      tasks_dropped: 0,
      tasks_open: 0,
    });
  });

  it("counts the day the way the close records it, split by what each task became", async () => {
    await createdTask({ title: "Still open", planned_for: TODAY });
    await createdTask({ title: "Also open", planned_for: TODAY });
    const done = await createdTask({ title: "Done", planned_for: TODAY });
    const dropped = await createdTask({ title: "Dropped", planned_for: TODAY });
    await app.request(`/v1/tasks/${done.id}/complete`, authorized({ method: "POST" }));
    await app.request(`/v1/tasks/${dropped.id}/drop`, authorized({ method: "POST" }));
    // Not planned for the day, so it belongs to none of these numbers.
    await createdTask({ title: "Backlog" });

    const res = await closePreview();

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      day: TODAY,
      tasks_planned: 4,
      tasks_done: 1,
      tasks_dropped: 1,
      tasks_open: 2,
    });
  });

  it("reports tasks_planned as the close reports it, and the open ones as what it would move", async () => {
    const carried = await createdTask({ title: "Carried", planned_for: TODAY });
    await createdTask({ title: "Returned", planned_for: TODAY });
    const done = await createdTask({ title: "Done", planned_for: TODAY });
    await app.request(`/v1/tasks/${done.id}/complete`, authorized({ method: "POST" }));

    const before = (await (await closePreview()).json()) as {
      tasks_planned: number;
      tasks_open: number;
    };
    const closed = (await (
      await closeDay({ tasks: [{ id: carried.id, planned_for: TOMORROW }] })
    ).json()) as { tasks_planned: number; tasks_carried: number; tasks_returned: number };

    // The preview is the same snapshot the close writes, and the open ones are exactly the pool
    // the close splits between carried and returned.
    expect(before.tasks_planned).toBe(closed.tasks_planned);
    expect(before.tasks_open).toBe(closed.tasks_carried + closed.tasks_returned);
  });

  it("changes nothing, so the close after it still has the day to act on", async () => {
    const task = await createdTask({ title: "Still here", planned_for: TODAY });

    await closePreview();

    const after = await app.request(`/v1/tasks/${task.id}`, authorized());
    await expect(after.json()).resolves.toMatchObject({ planned_for: TODAY, status: "open" });
    const closed = await closeDay();
    await expect(closed.json()).resolves.toMatchObject({ tasks_planned: 1, tasks_returned: 1 });
  });

  it("writes no close event, because nothing was closed", async () => {
    await createdTask({ title: "Still here", planned_for: TODAY });

    await closePreview();

    // The day reads as closed once a close event exists for it, and reading must not do that.
    const before = await stats(TODAY, TODAY);
    await expect(before.json()).resolves.toMatchObject({ stats: [{ day: TODAY, closed: false }] });

    await closeDay();

    const after = await stats(TODAY, TODAY);
    await expect(after.json()).resolves.toMatchObject({ stats: [{ day: TODAY, closed: true }] });
  });

  it("refuses an unauthenticated read", async () => {
    const res = await app.request("/v1/close");

    expect(res.status).toBe(401);
  });
});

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

    expect((await stats("2024-01-01", "2024-12-31")).status).toBe(200);
    expect((await stats("2024-01-01", "2025-01-01")).status).toBe(400);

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
