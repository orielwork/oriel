import { createApp } from "@api/app";
import { authorized, TEST_NOW, testAdapters } from "@api/testing";
import { DAY_MS } from "@oriel/core";
import { beforeEach, describe, expect, it } from "vitest";

const TASK_ID = "0193c0de-0000-7000-8000-0000000000bb";
const TODAY = "2026-12-19";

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

const createTask = (body: Record<string, unknown>) =>
  jsonRequest("/v1/tasks", "POST", { first_step: "Start", ...body });
const patchTask = (id: string, body: unknown) => jsonRequest(`/v1/tasks/${id}`, "PATCH", body);
const taskAction = (id: string, action: "complete" | "drop" | "reopen") =>
  app.request(`/v1/tasks/${id}/${action}`, authorized({ method: "POST" }));

async function created(
  body: Record<string, unknown>,
): Promise<Record<string, unknown> & { id: string }> {
  const res = await createTask(body);
  if (res.status !== 201) {
    throw new Error(`Creating a task failed with ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown> & { id: string };
}

describe("POST /v1/tasks", () => {
  it("creates a task directly with defaults", async () => {
    const res = await createTask({ title: "Write the draft" });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toEqual({
      id: expect.any(String),
      description: null,
      title: "Write the draft",
      next_action: "Start",
      trigger: null,
      deadline: null,
      planned_for: null,
      rank: null,
      status: "open",
      times_carried: 0,
      completed_at: null,
      deleted_at: null,
      deletion_token: null,
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
    });
  });

  it("accepts every editable field", async () => {
    const res = await createTask({
      title: "Call the bank",
      first_step: "Find the number",
      trigger: "after lunch",
      deadline: "2026-12-22",
      planned_for: TODAY,
    });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      title: "Call the bank",
      next_action: "Find the number",
      trigger: "after lunch",
      deadline: "2026-12-22",
      planned_for: TODAY,
      rank: expect.any(String),
    });
  });

  it("assigns ranks for append, before, after and end positions", async () => {
    const a = await created({ title: "A", planned_for: TODAY });
    const b = await created({ title: "B", planned_for: TODAY });
    expect(String(a.rank) < String(b.rank)).toBe(true);

    const first = await created({ title: "First", planned_for: TODAY, position: { before: a.id } });
    const middle = await created({
      title: "Middle",
      planned_for: TODAY,
      position: { after: a.id },
    });
    const end = await created({ title: "End", planned_for: TODAY, position: "end" });

    expect(String(first.rank) < String(a.rank)).toBe(true);
    expect(String(a.rank) < String(middle.rank)).toBe(true);
    expect(String(middle.rank) < String(b.rank)).toBe(true);
    expect(String(b.rank) < String(end.rank)).toBe(true);

    const list = await app.request("/v1/tasks?view=planned", authorized());
    await expect(list.json()).resolves.toMatchObject({
      tasks: [{ id: first.id }, { id: a.id }, { id: middle.id }, { id: b.id }, { id: end.id }],
    });
  });

  it("returns the existing task when a create reuses its id", async () => {
    const first = await createTask({ id: TASK_ID, title: "Original" });
    expect(first.status).toBe(201);

    now = TEST_NOW + 5000;
    const retry = await createTask({
      id: TASK_ID.toUpperCase(),
      title: "Different",
      planned_for: TODAY,
    });

    expect(retry.status).toBe(200);
    await expect(retry.json()).resolves.toMatchObject({
      id: TASK_ID,
      title: "Original",
      planned_for: null,
      rank: null,
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
    });
  });

  it("answers 404 or 409 for a missing or ineligible position target", async () => {
    const otherDay = await created({ title: "Tomorrow", planned_for: "2026-12-20" });

    const missing = await createTask({
      title: "New",
      planned_for: TODAY,
      position: { after: "0193c0de-0000-7000-8000-000000000999" },
    });
    expect(missing.status).toBe(404);

    const wrongDay = await createTask({
      title: "New",
      planned_for: TODAY,
      position: { after: otherDay.id },
    });
    expect(wrongDay.status).toBe(409);
  });

  it.each([
    [{}],
    [{ title: "" }],
    [{ title: "   " }],
    [{ title: "a\u0000b" }],
    [{ title: "Okay", first_step: " " }],
    [{ title: "Okay", first_step: "a\u0000b" }],
    [{ title: "Okay", trigger: "a\u0000b" }],
    [{ title: "Okay", deadline: "next week" }],
    [{ title: "Okay", planned_for: "tomorrow" }],
    [{ title: "Okay", planned_for: null, position: "end" }],
    [{ title: "Okay", planned_for: TODAY, position: "start" }],
    [{ title: "Okay", planned_for: TODAY, position: { after: "not-a-uuid" } }],
    [{ title: "Okay", planned_for: TODAY, position: { after: TASK_ID, extra: true } }],
    [{ title: "Okay", extra: true }],
    [{ title: "Okay", first_step: undefined }],
    [{ title: "Okay", status: "draft", first_step: undefined, planned_for: TODAY }],
  ])("refuses %j", async (body) => {
    const res = await createTask(body);

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("accepts a JSON content type with parameters", async () => {
    const res = await app.request(
      "/v1/tasks",
      authorized({
        method: "POST",
        headers: { "content-type": "application/json ; charset=utf-8" },
        body: JSON.stringify({ title: "With parameters", first_step: "Start" }),
      }),
    );
    expect(res.status).toBe(201);
  });

  it("requires a JSON content type", async () => {
    const res = await app.request(
      "/v1/tasks",
      authorized({ method: "POST", body: JSON.stringify({ title: "No type" }) }),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });
});

describe("GET /v1/tasks", () => {
  it("lists today tasks by rank and leaves other open tasks out", async () => {
    const first = await created({ title: "First", planned_for: TODAY });
    const second = await created({ title: "Second", planned_for: TODAY });
    await created({ title: "Tomorrow", planned_for: "2026-12-20" });
    await created({ title: "Unplanned" });
    const done = await created({ title: "Done", planned_for: TODAY });
    await taskAction(done.id, "complete");

    const res = await app.request("/v1/tasks?view=planned", authorized());
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      tasks: [{ id: first.id }, { id: second.id }],
      next_cursor: null,
    });
  });

  it("defaults to the today view", async () => {
    const task = await created({ title: "Today", planned_for: TODAY });

    const res = await app.request("/v1/tasks", authorized());
    await expect(res.json()).resolves.toMatchObject({ tasks: [{ id: task.id }] });
  });

  it("lists the backlog newest first, leaving out tasks planned for a later day", async () => {
    now = TEST_NOW;
    const unplanned = await created({ title: "Unplanned" });
    now = TEST_NOW + 1000;
    const past = await created({ title: "Past", planned_for: TODAY });
    // A day passing is the only way a task comes to be planned for one that has gone, now that
    // writing such a day is refused.
    now = TEST_NOW + DAY_MS;
    await created({ title: "Future", planned_for: "2026-12-21" });
    await created({ title: "Today", planned_for: "2026-12-20" });

    const res = await app.request("/v1/tasks?view=backlog", authorized());
    await expect(res.json()).resolves.toMatchObject({
      tasks: [{ id: past.id }, { id: unplanned.id }],
      next_cursor: null,
    });
  });

  it("lists every open task whatever its day, newest first, a page at a time", async () => {
    now = TEST_NOW;
    const unplanned = await created({ title: "Unplanned" });
    now = TEST_NOW + 1000;
    const today = await created({ title: "Today", planned_for: TODAY });
    now = TEST_NOW + 2000;
    const later = await created({ title: "Later", planned_for: "2026-12-25" });
    await created({ title: "Draft", status: "draft" });
    await created({ title: "Done", status: "done" });

    const read = async (query: string) =>
      (await (await app.request(`/v1/tasks?view=open${query}`, authorized())).json()) as {
        tasks: Array<{ id: string }>;
        next_cursor: string | null;
      };
    const first = await read("&limit=2");
    expect(first.tasks.map((task) => task.id)).toEqual([later.id, today.id]);

    const rest = await read(`&limit=2&cursor=${first.next_cursor}`);
    expect(rest).toMatchObject({ tasks: [{ id: unplanned.id }], next_cursor: null });
  });

  it("leaves a day's open tasks behind in the backlog once the day has passed", async () => {
    const leftover = await created({ title: "Leftover", planned_for: TODAY });
    now = TEST_NOW + DAY_MS;

    // The planned view answers for the day asked about, so yesterday's leftovers are not in it.
    await expect(
      (await app.request("/v1/tasks?view=planned", authorized())).json(),
    ).resolves.toMatchObject({ tasks: [] });
    // They are in the backlog instead, still carrying the day they were planned for until a
    // close either moves them on or sends them back.
    await expect(
      (await app.request("/v1/tasks?view=backlog", authorized())).json(),
    ).resolves.toMatchObject({ tasks: [{ id: leftover.id, planned_for: TODAY }] });
  });

  it("refuses a plan for a day that has passed, on create and on edit", async () => {
    const task = await created({ title: "Later", planned_for: TODAY });
    now = TEST_NOW + DAY_MS;

    expect((await patchTask(task.id, { planned_for: TODAY })).status).toBe(400);
    expect((await createTask({ title: "Backdated", planned_for: TODAY })).status).toBe(400);
    // Clearing a plan is always allowed, whatever day the task was on.
    expect((await patchTask(task.id, { planned_for: null })).status).toBe(200);
  });

  it("lists done and dropped tasks most recently changed first", async () => {
    const done = await created({ title: "Done" });
    const dropped = await created({ title: "Dropped" });
    await created({ title: "Open" });

    now = TEST_NOW + 1000;
    await taskAction(done.id, "complete");
    now = TEST_NOW + 2000;
    await taskAction(dropped.id, "drop");

    const res = await app.request("/v1/tasks?view=done", authorized());
    await expect(res.json()).resolves.toMatchObject({
      tasks: [{ id: dropped.id }, { id: done.id }],
    });
  });

  it("paginates with an opaque cursor in every view", async () => {
    const today = await created({ title: "Today", planned_for: TODAY });
    await created({ title: "Today 2", planned_for: TODAY });
    await created({ title: "Today 3", planned_for: TODAY });

    const first = await app.request("/v1/tasks?view=planned&limit=1", authorized());
    const firstBody = (await first.json()) as {
      tasks: { id: string }[];
      next_cursor: string | null;
    };
    expect(firstBody.tasks).toEqual([expect.objectContaining({ id: today.id })]);
    expect(firstBody.next_cursor).toEqual(expect.any(String));

    const second = await app.request(
      `/v1/tasks?view=planned&limit=2&cursor=${encodeURIComponent(firstBody.next_cursor ?? "")}`,
      authorized(),
    );
    await expect(second.json()).resolves.toMatchObject({
      tasks: [{ title: "Today 2" }, { title: "Today 3" }],
      next_cursor: null,
    });

    now = TEST_NOW + 1000;
    const backlogOlder = await created({ title: "Backlog 1" });
    now = TEST_NOW + 2000;
    const backlogNewer = await created({ title: "Backlog 2" });
    const backlog = await app.request("/v1/tasks?view=backlog&limit=1", authorized());
    const backlogBody = (await backlog.json()) as {
      tasks: { id: string }[];
      next_cursor: string | null;
    };
    expect(backlogBody.tasks).toEqual([expect.objectContaining({ id: backlogNewer.id })]);
    const backlogSecond = await app.request(
      `/v1/tasks?view=backlog&limit=1&cursor=${encodeURIComponent(backlogBody.next_cursor ?? "")}`,
      authorized(),
    );
    await expect(backlogSecond.json()).resolves.toMatchObject({
      tasks: [{ title: "Backlog 1" }],
      next_cursor: null,
    });

    await taskAction(backlogOlder.id, "complete");
    const done = await app.request("/v1/tasks?view=done&limit=1", authorized());
    const doneBody = (await done.json()) as {
      tasks: { id: string }[];
      next_cursor: string | null;
    };
    expect(doneBody.tasks).toEqual([expect.objectContaining({ id: backlogOlder.id })]);
    expect(doneBody.next_cursor).toBeNull();
  });

  it("treats an empty cursor as the first page", async () => {
    await created({ title: "Only", planned_for: TODAY });

    const res = await app.request("/v1/tasks?view=planned&cursor=", authorized());
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ tasks: [{ title: "Only" }] });
  });

  it.each([
    "view=lost",
    "limit=0",
    "limit=201",
    "limit=wat",
    "cursor=bad",
    "view=planned&cursor=c1:1:id",
    "view=planned&cursor=t1:bad!rank:id",
    "view=planned&cursor=t1:a0:",
    "view=backlog&cursor=t1:a0:id",
    "view=backlog&cursor=c1:notanint:id",
    "view=done&cursor=c1:1:",
    "deleted=yes",
  ])("refuses %s", async (query) => {
    const res = await app.request(`/v1/tasks?${query}`, authorized());

    expect(res.status).toBe(400);
  });
});

describe("GET /v1/tasks/planned-days", () => {
  const plannedDays = (from: string, to: string) =>
    app.request(`/v1/tasks/planned-days?from=${from}&to=${to}`, authorized());

  it("counts the tasks on each day that holds any, oldest first", async () => {
    await created({ title: "One", planned_for: TODAY });
    await created({ title: "Two", planned_for: TODAY });
    await created({ title: "Later", planned_for: "2026-12-24" });
    // Unplanned, so it belongs to no day and must not appear anywhere in the answer.
    await created({ title: "Someday" });

    const res = await plannedDays("2026-12-01", "2026-12-31");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      days: [
        { day: TODAY, tasks: 2 },
        { day: "2026-12-24", tasks: 1 },
      ],
    });
  });

  it("leaves out the days outside the range and the records in the trash", async () => {
    await created({ title: "Inside", planned_for: TODAY });
    const outside = await created({ title: "Outside", planned_for: "2027-02-02" });
    const binned = await created({ title: "Binned", planned_for: "2026-12-20" });
    expect(
      (await app.request(`/v1/tasks/${binned.id}`, authorized({ method: "DELETE" }))).status,
    ).toBe(204);

    const res = await plannedDays("2026-12-01", "2026-12-31");
    expect(await res.json()).toEqual({ days: [{ day: TODAY, tasks: 1 }] });
    expect(outside.id).toBeDefined();
  });

  it("stops counting a day once its work is finished, so a marked day never opens empty", async () => {
    const done = await created({ title: "Will finish", planned_for: TODAY });
    const open = await created({ title: "Still open", planned_for: TODAY });

    await taskAction(done.id, "complete");
    await expect((await plannedDays(TODAY, TODAY)).json()).resolves.toEqual({
      days: [{ day: TODAY, tasks: 1 }],
    });

    await taskAction(open.id, "complete");
    await expect((await plannedDays(TODAY, TODAY)).json()).resolves.toEqual({ days: [] });
  });

  it("refuses a backwards range and one wider than a year", async () => {
    expect((await plannedDays("2026-12-31", "2026-12-01")).status).toBe(400);
    expect((await plannedDays("2026-01-01", "2027-12-31")).status).toBe(400);
  });

  // The path sits where a task id would, so the static route has to win the match.
  it("is not read as a task id", async () => {
    expect((await plannedDays(TODAY, TODAY)).status).toBe(200);
  });
});

describe("GET /v1/tasks/{id}", () => {
  it("returns one task and answers 404 for an unknown one", async () => {
    const task = await created({ title: "Read me" });

    const res = await app.request(`/v1/tasks/${task.id}`, authorized());
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ id: task.id, title: "Read me" });

    const missing = await app.request(
      "/v1/tasks/0193c0de-0000-7000-8000-000000000999",
      authorized(),
    );
    expect(missing.status).toBe(404);
    expect(missing.headers.get("content-type")).toContain("application/problem+json");
  });
});

describe("PATCH /v1/tasks/{id}", () => {
  it("edits the text fields and leaves the plan alone", async () => {
    const task = await created({ title: "Old", planned_for: TODAY });

    now = TEST_NOW + 1000;
    const res = await patchTask(task.id, {
      title: "New",
      description: "Why it matters",
      trigger: "at the desk",
      deadline: "2026-12-21",
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      title: "New",
      description: "Why it matters",
      next_action: "Start",
      trigger: "at the desk",
      deadline: "2026-12-21",
      planned_for: TODAY,
      rank: task.rank,
      updated_at: TEST_NOW + 1000,
    });
  });

  it("plans, reorders, moves and unplans a task", async () => {
    const anchor = await created({ title: "Anchor", planned_for: TODAY });
    const task = await created({ title: "Task", trigger: "morning" });

    now = TEST_NOW + 1000;
    const planned = await patchTask(task.id, { planned_for: TODAY });
    expect(planned.status).toBe(200);
    const plannedBody = (await planned.json()) as { rank: string | null };
    expect(plannedBody.rank).toEqual(expect.any(String));

    const before = await patchTask(task.id, { position: { before: anchor.id } });
    expect(before.status).toBe(200);
    const beforeBody = (await before.json()) as { rank: string | null };
    expect(String(beforeBody.rank) < String(anchor.rank)).toBe(true);

    const list = await app.request("/v1/tasks?view=planned", authorized());
    await expect(list.json()).resolves.toMatchObject({
      tasks: [{ id: task.id }, { id: anchor.id }],
    });

    now = TEST_NOW + 2000;
    const moved = await patchTask(task.id, { planned_for: "2026-12-20" });
    await expect(moved.json()).resolves.toMatchObject({
      planned_for: "2026-12-20",
      rank: expect.any(String),
      updated_at: TEST_NOW + 2000,
    });

    const unplanned = await patchTask(task.id, { planned_for: null });
    await expect(unplanned.json()).resolves.toMatchObject({
      planned_for: null,
      rank: null,
      trigger: null,
      updated_at: TEST_NOW + 2000,
    });
  });

  it("refuses ineligible planning and position changes", async () => {
    const otherDay = await created({ title: "Tomorrow", planned_for: "2026-12-20" });
    const unplanned = await created({ title: "Unplanned" });
    const done = await created({ title: "Done" });
    await taskAction(done.id, "complete");

    const unplannedPosition = await patchTask(unplanned.id, { position: "end" });
    expect(unplannedPosition.status).toBe(409);

    const self = await patchTask(otherDay.id, {
      position: { after: otherDay.id },
    });
    expect(self.status).toBe(409);

    const missing = await patchTask(otherDay.id, {
      position: { after: "0193c0de-0000-7000-8000-000000000999" },
    });
    expect(missing.status).toBe(404);

    const wrongDay = await patchTask(otherDay.id, {
      planned_for: TODAY,
      position: { after: otherDay.id },
    });
    expect(wrongDay.status).toBe(409);

    const planDone = await patchTask(done.id, { planned_for: TODAY });
    expect(planDone.status).toBe(409);

    const unknown = await patchTask("0193c0de-0000-7000-8000-000000000999", { title: "x" });
    expect(unknown.status).toBe(404);
  });

  it.each([
    [{ title: "" }],
    [{ title: "a\u0000b" }],
    [{ description: "a\u0000b" }],
    [{ trigger: "a\u0000b" }],
    [{ deadline: "next week" }],
    [{ planned_for: "tomorrow" }],
    [{ position: "start" }],
    [{ extra: true }],
  ])("refuses %j", async (body) => {
    const task = await created({ title: "Task" });

    const res = await patchTask(task.id, body);

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("accepts a JSON content type with parameters", async () => {
    const task = await created({ title: "Task" });
    const res = await app.request(
      `/v1/tasks/${task.id}`,
      authorized({
        method: "PATCH",
        headers: { "content-type": "application/json ; charset=utf-8" },
        body: JSON.stringify({ title: "New" }),
      }),
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ title: "New" });
  });

  it("requires a JSON content type", async () => {
    const task = await created({ title: "Task" });
    const res = await app.request(
      `/v1/tasks/${task.id}`,
      authorized({ method: "PATCH", body: JSON.stringify({ title: "New" }) }),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });
});

describe("POST /v1/tasks/{id}/complete, /drop and /reopen", () => {
  it("completes, reopens, drops and reopens a task", async () => {
    const task = await created({ title: "Task" });

    now = TEST_NOW + 1000;
    const completed = await taskAction(task.id, "complete");
    expect(completed.status).toBe(200);
    await expect(completed.json()).resolves.toMatchObject({
      status: "done",
      completed_at: TEST_NOW + 1000,
      updated_at: TEST_NOW + 1000,
    });

    expect((await taskAction(task.id, "complete")).status).toBe(409);
    expect((await taskAction(task.id, "drop")).status).toBe(409);

    now = TEST_NOW + 2000;
    const reopened = await taskAction(task.id, "reopen");
    await expect(reopened.json()).resolves.toMatchObject({
      status: "open",
      completed_at: null,
      updated_at: TEST_NOW + 2000,
    });
    expect((await taskAction(task.id, "reopen")).status).toBe(409);

    now = TEST_NOW + 3000;
    const dropped = await taskAction(task.id, "drop");
    await expect(dropped.json()).resolves.toMatchObject({
      status: "dropped",
      completed_at: null,
      updated_at: TEST_NOW + 3000,
    });
    expect((await taskAction(task.id, "drop")).status).toBe(409);

    const reopenedAgain = await taskAction(task.id, "reopen");
    await expect(reopenedAgain.json()).resolves.toMatchObject({ status: "open" });
  });

  it.each(["complete", "drop", "reopen"] as const)(
    "answers 404 for an unknown task on /%s",
    async (action) => {
      const res = await taskAction("0193c0de-0000-7000-8000-000000000999", action);
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).toContain("application/problem+json");
    },
  );
});

describe("the day a task view is measured against", () => {
  const TOMORROW = "2026-12-20";

  async function listed(query: string): Promise<string[]> {
    const res = await app.request(`/v1/tasks?${query}`, authorized());
    if (res.status !== 200) {
      throw new Error(`Listing failed with ${res.status}: ${await res.text()}`);
    }
    const body = (await res.json()) as { tasks: { title: string }[] };
    return body.tasks.map((task) => task.title);
  }

  it("answers a different planned list for today and for tomorrow", async () => {
    await created({ title: "Today's", planned_for: TODAY });
    await created({ title: "Tomorrow's", planned_for: TOMORROW });

    expect(await listed("view=planned")).toEqual(["Today's"]);
    expect(await listed(`view=planned&date=${TODAY}`)).toEqual(["Today's"]);
    expect(await listed(`view=planned&date=${TOMORROW}`)).toEqual(["Tomorrow's"]);
  });

  it("measures the backlog against the requested day, not the real one", async () => {
    await created({ title: "Unplanned" });
    await created({ title: "Today's", planned_for: TODAY });

    // Planning today, a task already on today is committed rather than a candidate.
    expect(await listed(`view=backlog&date=${TODAY}`)).toEqual(["Unplanned"]);
    // Planning tomorrow, that same task sits behind the day being planned, so it is a candidate.
    expect((await listed(`view=backlog&date=${TOMORROW}`)).sort()).toEqual([
      "Today's",
      "Unplanned",
    ]);
  });

  it("moves a task between the two lists of the day it was planned for", async () => {
    const task = await created({ title: "Sort the loft" });

    expect(await listed(`view=backlog&date=${TOMORROW}`)).toEqual(["Sort the loft"]);

    await patchTask(task.id, { planned_for: TOMORROW, position: "end" });

    expect(await listed(`view=planned&date=${TOMORROW}`)).toEqual(["Sort the loft"]);
    expect(await listed(`view=backlog&date=${TOMORROW}`)).toEqual([]);

    await patchTask(task.id, { planned_for: null });

    expect(await listed(`view=planned&date=${TOMORROW}`)).toEqual([]);
    expect(await listed(`view=backlog&date=${TOMORROW}`)).toEqual(["Sort the loft"]);
  });

  it("ignores the date on the views that have no day", async () => {
    const done = await created({ title: "Finished", planned_for: TODAY });
    await taskAction(done.id, "complete");
    await jsonRequest("/v1/tasks", "POST", { title: "Half an idea", status: "draft" });

    expect(await listed(`view=done&date=${TOMORROW}`)).toEqual(["Finished"]);
    expect(await listed(`view=drafts&date=${TOMORROW}`)).toEqual(["Half an idea"]);
  });

  it("refuses a date that is not a calendar date", async () => {
    for (const bad of ["yesterday", "2026-13-01", "2026-12-19T09:00:00Z"]) {
      const res = await app.request(
        `/v1/tasks?view=planned&date=${encodeURIComponent(bad)}`,
        authorized(),
      );
      expect(res.status).toBe(400);
    }
  });

  it("reports the workspace day the views default to, across the start hour", async () => {
    const before = await app.request("/v1/workspace", authorized());
    await expect(before.json()).resolves.toMatchObject({ current_day: TODAY });

    // The day starts at 04:00, so 02:00 the next morning still belongs to the day before.
    now = Date.parse("2026-12-20T02:00:00Z");
    const stillYesterday = await app.request("/v1/workspace", authorized());
    await expect(stillYesterday.json()).resolves.toMatchObject({ current_day: TODAY });

    now = Date.parse("2026-12-20T05:00:00Z");
    const crossed = await app.request("/v1/workspace", authorized());
    await expect(crossed.json()).resolves.toMatchObject({ current_day: TOMORROW });
  });
});
