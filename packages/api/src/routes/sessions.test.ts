import { createApp } from "@api/app";
import { authorized, TEST_NOW, testAdapters } from "@api/testing";
import { beforeEach, describe, expect, it } from "vitest";

const MINUTE = 60_000;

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

async function createdTask(body: Record<string, unknown> = { title: "Task" }): Promise<string> {
  const res = await jsonRequest("/v1/tasks", "POST", { first_step: "Start", ...body });
  if (res.status !== 201) {
    throw new Error(`Creating a task failed with ${res.status}: ${await res.text()}`);
  }
  return ((await res.json()) as { id: string }).id;
}

async function startedSession(taskId: string, body: Record<string, unknown> = {}) {
  const res = await jsonRequest("/v1/sessions", "POST", { task_id: taskId, ...body });
  if (res.status !== 201) {
    throw new Error(`Starting a session failed with ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown> & { id: string };
}

const sendEvent = (sessionId: string, body: unknown) =>
  jsonRequest(`/v1/sessions/${sessionId}/events`, "POST", body);

describe("POST /v1/sessions", () => {
  it("starts a session with defaults and exposes it as active and by id", async () => {
    const taskId = await createdTask({ title: "Write" });

    const res = await jsonRequest("/v1/sessions", "POST", { task_id: taskId });
    expect(res.status).toBe(201);
    const session = (await res.json()) as Record<string, unknown>;
    expect(session).toEqual({
      id: expect.any(String),
      task_id: taskId,
      planned_focus_minutes: 25,
      state: "focus",
      started_at: TEST_NOW,
      ended_at: null,
      deleted_at: null,
      deletion_token: null,
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
    });

    const startEvent = {
      id: expect.any(String),
      session_id: session.id,
      type: "start",
      at: TEST_NOW,
      capture_id: null,
      created_at: TEST_NOW,
    };

    // The running session answers with its timing as well as its totals, because the ring, the
    // check-in and the suggested break are all read from it.
    const active = await app.request("/v1/sessions/active", authorized());
    expect(active.status).toBe(200);
    await expect(active.json()).resolves.toEqual({
      ...session,
      events: [startEvent],
      durations: { focus_ms: 0, interrupted_ms: 0, break_ms: 0, interruptions: 0 },
      focus_since: TEST_NOW,
      focus_carried_ms: 0,
      check_in_due_at: TEST_NOW + 60 * MINUTE,
      break_due_at: null,
      abandoned_at: null,
    });

    now = TEST_NOW + 5 * MINUTE;
    const detail = await app.request(`/v1/sessions/${session.id}`, authorized());
    expect(detail.status).toBe(200);
    await expect(detail.json()).resolves.toEqual({
      ...session,
      events: [startEvent],
      durations: {
        focus_ms: 5 * MINUTE,
        interrupted_ms: 0,
        break_ms: 0,
        interruptions: 0,
      },
      focus_since: TEST_NOW,
      focus_carried_ms: 0,
      check_in_due_at: TEST_NOW + 60 * MINUTE,
      break_due_at: null,
      abandoned_at: null,
    });
  });

  it("accepts a custom focus length, client id and timestamp", async () => {
    const taskId = await createdTask();
    const id = "0193c0de-0000-7000-8000-0000000000aa";

    const past = await jsonRequest("/v1/sessions", "POST", {
      id,
      task_id: taskId,
      planned_focus_minutes: 10,
      at: TEST_NOW - MINUTE,
    });
    expect(past.status).toBe(201);
    await expect(past.json()).resolves.toMatchObject({
      id,
      planned_focus_minutes: 10,
      started_at: TEST_NOW - MINUTE,
    });

    const retry = await jsonRequest("/v1/sessions", "POST", {
      id: id.toUpperCase(),
      task_id: taskId,
      planned_focus_minutes: 50,
    });
    expect(retry.status).toBe(200);
    await expect(retry.json()).resolves.toMatchObject({
      id,
      planned_focus_minutes: 10,
      started_at: TEST_NOW - MINUTE,
    });

    await sendEvent(id, { type: "end" });
    now = TEST_NOW + 1000;
    const clamped = await jsonRequest("/v1/sessions", "POST", {
      task_id: taskId,
      at: now + 60_000,
    });
    expect(clamped.status).toBe(201);
    await expect(clamped.json()).resolves.toMatchObject({ started_at: now });
  });

  it("answers 404 for a missing task and 409 for a non-open or already-active one", async () => {
    const taskId = await createdTask();
    const doneId = await createdTask({ title: "Done" });
    await app.request(`/v1/tasks/${doneId}/complete`, authorized({ method: "POST" }));

    const missing = await jsonRequest("/v1/sessions", "POST", {
      task_id: "0193c0de-0000-7000-8000-000000000999",
    });
    expect(missing.status).toBe(404);

    const notOpen = await jsonRequest("/v1/sessions", "POST", { task_id: doneId });
    expect(notOpen.status).toBe(409);

    await startedSession(taskId);
    const active = await jsonRequest("/v1/sessions", "POST", { task_id: taskId });
    expect(active.status).toBe(409);
    expect(active.headers.get("content-type")).toContain("application/problem+json");
  });

  it("refuses a timestamp more than 5 minutes in the future", async () => {
    const taskId = await createdTask();
    const res = await jsonRequest("/v1/sessions", "POST", {
      task_id: taskId,
      at: TEST_NOW + 6 * MINUTE,
    });
    expect(res.status).toBe(400);

    const outOfRange = await jsonRequest("/v1/sessions", "POST", {
      task_id: taskId,
      at: -8_640_000_000_000_001,
    });
    expect(outOfRange.status).toBe(400);
  });

  it.each([
    [{}],
    [{ task_id: "not-a-uuid" }],
    [{ task_id: "0193c0de-0000-7000-8000-000000000999", planned_focus_minutes: 0 }],
    [{ task_id: "0193c0de-0000-7000-8000-000000000999", planned_focus_minutes: -5 }],
    [{ task_id: "0193c0de-0000-7000-8000-000000000999", planned_focus_minutes: 2.5 }],
    [{ task_id: "0193c0de-0000-7000-8000-000000000999", at: "now" }],
    [{ task_id: "0193c0de-0000-7000-8000-000000000999", extra: true }],
  ])("refuses %j", async (body) => {
    const res = await jsonRequest("/v1/sessions", "POST", body);
    expect(res.status).toBe(400);
  });

  it("accepts a JSON content type with parameters and requires one", async () => {
    const taskId = await createdTask();
    const withParameters = await app.request(
      "/v1/sessions",
      authorized({
        method: "POST",
        headers: { "content-type": "application/json ; charset=utf-8" },
        body: JSON.stringify({ task_id: taskId }),
      }),
    );
    expect(withParameters.status).toBe(201);

    const missing = await app.request(
      "/v1/sessions",
      authorized({ method: "POST", body: JSON.stringify({ task_id: taskId }) }),
    );
    expect(missing.status).toBe(400);
  });
});

describe("GET /v1/sessions", () => {
  it("answers 404 for active when none is running and for an unknown id", async () => {
    const active = await app.request("/v1/sessions/active", authorized());
    expect(active.status).toBe(404);

    const missing = await app.request(
      "/v1/sessions/0193c0de-0000-7000-8000-000000000999",
      authorized(),
    );
    expect(missing.status).toBe(404);

    const invalid = await app.request("/v1/sessions/not-a-uuid", authorized());
    expect(invalid.status).toBe(400);
  });
});

describe("POST /v1/sessions/{id}/events", () => {
  it("records a full session and exposes events, durations and interruption notes", async () => {
    const taskId = await createdTask({ title: "Write" });
    const session = await startedSession(taskId);

    now = TEST_NOW + 10 * MINUTE;
    const interrupted = await sendEvent(session.id, {
      type: "interrupt",
      note: "Call the bank",
    });
    expect(interrupted.status).toBe(200);
    const interruptedBody = (await interrupted.json()) as {
      state: string;
      events: { type: string; capture_id: string | null }[];
      durations: Record<string, number>;
    };
    expect(interruptedBody.state).toBe("interrupted");
    expect(interruptedBody.events.map((event) => event.type)).toEqual(["start", "interrupt"]);
    expect(interruptedBody.events[1]?.capture_id).toEqual(expect.any(String));
    expect(interruptedBody.durations).toEqual({
      focus_ms: 10 * MINUTE,
      interrupted_ms: 0,
      break_ms: 0,
      interruptions: 1,
    });

    const inbox = await app.request("/v1/captures?view=inbox", authorized());
    await expect(inbox.json()).resolves.toMatchObject({
      captures: [
        {
          id: interruptedBody.events[1]?.capture_id,
          text: "Call the bank",
          source: "interruption",
          processed_at: null,
        },
      ],
    });

    now = TEST_NOW + 12 * MINUTE;
    const resumed = await sendEvent(session.id, { type: "resume" });
    await expect(resumed.json()).resolves.toMatchObject({
      focus_since: TEST_NOW + 12 * MINUTE,
      focus_carried_ms: 10 * MINUTE,
    });
    now = TEST_NOW + 30 * MINUTE;
    await sendEvent(session.id, { type: "break" });
    now = TEST_NOW + 35 * MINUTE;
    await sendEvent(session.id, { type: "resume" });

    now = TEST_NOW + 50 * MINUTE;
    const ended = await sendEvent(session.id, { type: "end" });
    expect(ended.status).toBe(200);
    await expect(ended.json()).resolves.toMatchObject({
      state: "ended",
      ended_at: TEST_NOW + 50 * MINUTE,
      events: [
        { type: "start", at: TEST_NOW },
        { type: "interrupt", at: TEST_NOW + 10 * MINUTE },
        { type: "resume", at: TEST_NOW + 12 * MINUTE },
        { type: "break", at: TEST_NOW + 30 * MINUTE },
        { type: "resume", at: TEST_NOW + 35 * MINUTE },
        { type: "end", at: TEST_NOW + 50 * MINUTE },
      ],
      durations: {
        focus_ms: 43 * MINUTE,
        interrupted_ms: 2 * MINUTE,
        break_ms: 5 * MINUTE,
        interruptions: 1,
      },
    });

    const active = await app.request("/v1/sessions/active", authorized());
    expect(active.status).toBe(404);
    const task = await app.request(`/v1/tasks/${taskId}`, authorized());
    await expect(task.json()).resolves.toMatchObject({ status: "open" });
  });

  it("interrupts without a note and accepts equal or past event times", async () => {
    const taskId = await createdTask();
    const session = await startedSession(taskId);

    now = TEST_NOW + 2 * MINUTE;
    const interrupted = await sendEvent(session.id, {
      type: "interrupt",
      at: TEST_NOW,
    });
    expect(interrupted.status).toBe(200);
    await expect(interrupted.json()).resolves.toMatchObject({
      state: "interrupted",
      events: [
        { type: "start", at: TEST_NOW, capture_id: null },
        { type: "interrupt", at: TEST_NOW, capture_id: null },
      ],
    });

    const inbox = await app.request("/v1/captures?view=inbox", authorized());
    await expect(inbox.json()).resolves.toMatchObject({ captures: [] });
  });

  it("clamps a future event time within 5 minutes and rejects one beyond it", async () => {
    const taskId = await createdTask();
    const session = await startedSession(taskId);

    const beyond = await sendEvent(session.id, {
      type: "break",
      at: TEST_NOW + 6 * MINUTE,
    });
    expect(beyond.status).toBe(400);

    const outOfRange = await sendEvent(session.id, {
      type: "break",
      at: -8_640_000_000_000_001,
    });
    expect(outOfRange.status).toBe(400);

    const clamped = await sendEvent(session.id, {
      type: "break",
      at: TEST_NOW + MINUTE,
    });
    expect(clamped.status).toBe(200);
    await expect(clamped.json()).resolves.toMatchObject({
      events: [{ type: "start" }, { type: "break", at: TEST_NOW }],
    });
  });

  it("rejects an earlier time, an invalid transition, an ended session and a missing one", async () => {
    const taskId = await createdTask();
    const session = await startedSession(taskId);

    now = TEST_NOW + 5 * MINUTE;
    const earlier = await sendEvent(session.id, { type: "break", at: TEST_NOW - 1 });
    expect(earlier.status).toBe(400);

    const invalid = await sendEvent(session.id, { type: "resume" });
    expect(invalid.status).toBe(409);

    await sendEvent(session.id, { type: "end" });
    const ended = await sendEvent(session.id, { type: "break" });
    expect(ended.status).toBe(409);

    const missing = await sendEvent("0193c0de-0000-7000-8000-000000000999", { type: "break" });
    expect(missing.status).toBe(404);
  });

  it("completes the task when ending with complete_task", async () => {
    const taskId = await createdTask();
    const session = await startedSession(taskId);

    now = TEST_NOW + 20 * MINUTE;
    const ended = await sendEvent(session.id, { type: "end", complete_task: true });
    expect(ended.status).toBe(200);
    await expect(ended.json()).resolves.toMatchObject({
      state: "ended",
      durations: { focus_ms: 20 * MINUTE },
    });

    const task = await app.request(`/v1/tasks/${taskId}`, authorized());
    await expect(task.json()).resolves.toMatchObject({
      status: "done",
      completed_at: now,
      updated_at: now,
    });
  });

  it("completes or drops a task only after ending its active session", async () => {
    for (const action of ["complete", "drop"] as const) {
      const taskId = await createdTask({ title: `Task ${action}` });
      const startedAt = now;
      const session = await startedSession(taskId);
      now = startedAt + 3 * MINUTE;

      const changed = await app.request(
        `/v1/tasks/${taskId}/${action}`,
        authorized({ method: "POST" }),
      );
      expect(changed.status).toBe(200);
      await expect(changed.json()).resolves.toMatchObject({
        status: action === "complete" ? "done" : "dropped",
      });

      const active = await app.request("/v1/sessions/active", authorized());
      expect(active.status).toBe(404);
      const detail = await app.request(`/v1/sessions/${session.id}`, authorized());
      await expect(detail.json()).resolves.toMatchObject({
        state: "ended",
        ended_at: startedAt + 3 * MINUTE,
        events: [
          { type: "start", at: startedAt },
          { type: "end", at: startedAt + 3 * MINUTE },
        ],
        durations: {
          focus_ms: 3 * MINUTE,
          interrupted_ms: 0,
          break_ms: 0,
          interruptions: 0,
        },
      });
    }
  });

  it.each([
    [{}],
    [{ type: "start" }],
    [{ type: "break", at: "now" }],
    [{ type: "interrupt", note: " " }],
    [{ type: "interrupt", note: "a\u0000b" }],
    [{ type: "end", complete_task: "yes" }],
    [{ type: "end", extra: true }],
  ])("refuses %j", async (body) => {
    const taskId = await createdTask();
    const session = await startedSession(taskId);

    const res = await sendEvent(session.id, body);
    expect(res.status).toBe(400);
  });

  it("accepts a JSON content type with parameters and requires one", async () => {
    const taskId = await createdTask();
    const session = await startedSession(taskId);

    const withParameters = await app.request(
      `/v1/sessions/${session.id}/events`,
      authorized({
        method: "POST",
        headers: { "content-type": "application/json ; charset=utf-8" },
        body: JSON.stringify({ type: "break" }),
      }),
    );
    expect(withParameters.status).toBe(200);

    const missing = await app.request(
      `/v1/sessions/${session.id}/events`,
      authorized({ method: "POST", body: JSON.stringify({ type: "resume" }) }),
    );
    expect(missing.status).toBe(400);
  });
});

describe("the focus check-in", () => {
  it("counts the hour and no more while nobody has answered", async () => {
    const session = await startedSession(await createdTask());

    now = TEST_NOW + 8 * 60 * MINUTE;
    const res = await app.request("/v1/sessions/active", authorized());

    await expect(res.json()).resolves.toMatchObject({
      durations: { focus_ms: 60 * MINUTE },
      focus_since: TEST_NOW,
      focus_carried_ms: 0,
      check_in_due_at: TEST_NOW + 60 * MINUTE,
      abandoned_at: null,
    });
    expect(session.state).toBe("focus");
  });

  it("credits the whole stretch when the answer comes while the question is fresh", async () => {
    const session = await startedSession(await createdTask());

    now = TEST_NOW + 65 * MINUTE;
    const res = await sendEvent(session.id, { type: "checkin" });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      state: "focus",
      durations: { focus_ms: 65 * MINUTE },
      // The clock restarts from the answer, so the question comes back an hour after it.
      check_in_due_at: TEST_NOW + 125 * MINUTE,
    });
  });

  it("credits only what a backdated answer claims, and restarts from its arrival", async () => {
    const session = await startedSession(await createdTask());

    now = TEST_NOW + 8 * 60 * MINUTE;
    const res = await sendEvent(session.id, { type: "checkin", at: TEST_NOW + 60 * MINUTE });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      state: "focus",
      // The hour it attests to and nothing for the seven the laptop spent asleep.
      durations: { focus_ms: 60 * MINUTE },
      focus_since: now,
      check_in_due_at: now + 60 * MINUTE,
    });
  });

  it("trims the hour when the work stopped earlier than the cap", async () => {
    const session = await startedSession(await createdTask());

    now = TEST_NOW + 8 * 60 * MINUTE;
    const res = await sendEvent(session.id, { type: "checkin", at: TEST_NOW + 20 * MINUTE });

    await expect(res.json()).resolves.toMatchObject({ durations: { focus_ms: 20 * MINUTE } });
  });

  it("refuses a check-in on a session that is not focusing", async () => {
    const session = await startedSession(await createdTask());
    await sendEvent(session.id, { type: "break" });

    const res = await sendEvent(session.id, { type: "checkin" });

    expect(res.status).toBe(409);
  });
});

describe("a session left on a break", () => {
  it("stops being the running session, while the read itself writes nothing", async () => {
    const session = await startedSession(await createdTask());
    now = TEST_NOW + 25 * MINUTE;
    await sendEvent(session.id, { type: "break" });

    // Short of the hour, so the clean-up has not had its turn and this really is only a read.
    now = TEST_NOW + 58 * MINUTE;
    expect((await app.request("/v1/sessions/active", authorized())).status).toBe(404);

    const detail = await app.request(`/v1/sessions/${session.id}`, authorized());
    await expect(detail.json()).resolves.toMatchObject({
      // Still the running row: reading the session is not the act that ends it.
      state: "break",
      ended_at: null,
      abandoned_at: TEST_NOW + 25 * MINUTE,
      durations: { focus_ms: 25 * MINUTE, break_ms: 0 },
    });
  });

  it("is closed by the hourly clean-up when nobody comes back to it", async () => {
    const session = await startedSession(await createdTask());
    now = TEST_NOW + 25 * MINUTE;
    await sendEvent(session.id, { type: "break" });

    // Nothing the user does ends a session they walked away from, so the clean-up is what must.
    now = TEST_NOW + 90 * MINUTE;
    const active = await app.request("/v1/sessions/active", authorized());

    expect(active.status).toBe(404);
    const detail = await app.request(`/v1/sessions/${session.id}`, authorized());
    await expect(detail.json()).resolves.toMatchObject({
      state: "ended",
      ended_at: TEST_NOW + 25 * MINUTE,
    });
  });

  it("is ended where the break began by the next write, which then refuses the event", async () => {
    const session = await startedSession(await createdTask());
    now = TEST_NOW + 25 * MINUTE;
    await sendEvent(session.id, { type: "break" });

    now = TEST_NOW + 58 * MINUTE;
    const res = await sendEvent(session.id, { type: "resume" });

    expect(res.status).toBe(409);
    const detail = await app.request(`/v1/sessions/${session.id}`, authorized());
    await expect(detail.json()).resolves.toMatchObject({
      state: "ended",
      ended_at: TEST_NOW + 25 * MINUTE,
      durations: { focus_ms: 25 * MINUTE, break_ms: 0 },
    });
  });

  it("keeps what was done since a long break when breaks are made shorter", async () => {
    const limits = { break_minutes: 45, longer_breaks: false };
    expect((await jsonRequest("/v1/workspace", "PATCH", limits)).status).toBe(200);
    const session = await startedSession(await createdTask());
    now = TEST_NOW + 25 * MINUTE;
    await sendEvent(session.id, { type: "break" });
    now = TEST_NOW + 85 * MINUTE;
    expect((await sendEvent(session.id, { type: "resume" })).status).toBe(200);

    expect((await jsonRequest("/v1/workspace", "PATCH", { break_minutes: 5 })).status).toBe(200);
    now = TEST_NOW + 100 * MINUTE;
    const res = await sendEvent(session.id, { type: "end" });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      ended_at: now,
      durations: { focus_ms: 40 * MINUTE, break_ms: 60 * MINUTE },
    });
  });

  it("is ended where the break began when its task is completed much later", async () => {
    const taskId = await createdTask();
    const session = await startedSession(taskId);
    now = TEST_NOW + 25 * MINUTE;
    await sendEvent(session.id, { type: "break" });

    now = TEST_NOW + 58 * MINUTE;
    const res = await app.request(`/v1/tasks/${taskId}/complete`, authorized({ method: "POST" }));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ completed_at: now });
    const detail = await app.request(`/v1/sessions/${session.id}`, authorized());
    await expect(detail.json()).resolves.toMatchObject({
      state: "ended",
      ended_at: TEST_NOW + 25 * MINUTE,
      durations: { focus_ms: 25 * MINUTE, break_ms: 0 },
    });
  });

  it("does not stand in the way of the next session", async () => {
    const taskId = await createdTask();
    const session = await startedSession(taskId);
    now = TEST_NOW + 25 * MINUTE;
    await sendEvent(session.id, { type: "break" });

    now = TEST_NOW + 58 * MINUTE;
    const res = await jsonRequest("/v1/sessions", "POST", { task_id: taskId });

    expect(res.status).toBe(201);
    const detail = await app.request(`/v1/sessions/${session.id}`, authorized());
    await expect(detail.json()).resolves.toMatchObject({ state: "ended" });
  });

  it("holds a break that is still inside the limit", async () => {
    const session = await startedSession(await createdTask());
    now = TEST_NOW + 25 * MINUTE;
    await sendEvent(session.id, { type: "break" });

    now = TEST_NOW + 40 * MINUTE;
    const res = await sendEvent(session.id, { type: "resume" });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      state: "focus",
      durations: { break_ms: 15 * MINUTE },
    });
  });

  it("names when the suggested break is over, read from the focus it followed", async () => {
    const session = await startedSession(await createdTask());
    now = TEST_NOW + 40 * MINUTE;
    const res = await sendEvent(session.id, { type: "break" });

    // Forty minutes of focus earns eight, not the five a shorter stretch would.
    await expect(res.json()).resolves.toMatchObject({
      break_due_at: TEST_NOW + 48 * MINUTE,
    });
  });
});

describe("an interruption's note", () => {
  it("carries a title into the capture it becomes", async () => {
    const session = await startedSession(await createdTask());

    const res = await sendEvent(session.id, {
      type: "interrupt",
      note_title: "The landlord rang",
      note: "He wants the form by Friday",
    });

    expect(res.status).toBe(200);
    const captures = await app.request("/v1/captures", authorized());
    await expect(captures.json()).resolves.toMatchObject({
      captures: [
        {
          title: "The landlord rang",
          text: "He wants the form by Friday",
          source: "interruption",
        },
      ],
    });
  });

  it("refuses a title with no note to belong to", async () => {
    const session = await startedSession(await createdTask());

    const res = await sendEvent(session.id, { type: "interrupt", note_title: "The phone" });

    expect(res.status).toBe(400);
  });

  it("still interrupts with nothing written at all", async () => {
    const session = await startedSession(await createdTask());

    const res = await sendEvent(session.id, { type: "interrupt" });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ state: "interrupted" });
    const captures = await app.request("/v1/captures", authorized());
    await expect(captures.json()).resolves.toMatchObject({ captures: [] });
  });
});
