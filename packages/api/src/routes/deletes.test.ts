import { createApp } from "@api/app";
import { authorized, TEST_NOW, TEST_WORKSPACE, testAdapters } from "@api/testing";
import { DAY_MS } from "@oriel/core";
import { activityEvents } from "@oriel/db/schema";
import { beforeEach, describe, expect, it } from "vitest";

const MISSING = "0193c0de-0000-7000-8000-000000000999";

let app: ReturnType<typeof createApp>;
let adapters: Awaited<ReturnType<typeof testAdapters>>;

beforeEach(async () => {
  adapters = await testAdapters();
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

async function created(
  path: string,
  body: unknown,
): Promise<Record<string, unknown> & { id: string }> {
  const res = await jsonRequest(path, "POST", body);
  if (res.status !== 201) {
    throw new Error(`Creating ${path} failed with ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown> & { id: string };
}

const restore = (path: string, token: string) =>
  jsonRequest(`${path}/restore`, "POST", { deletion_token: token });

describe("deleting and restoring", () => {
  it("deletes an capture, exposes its tombstone by id and restores it with the token", async () => {
    const capture = await created("/v1/captures", { text: "Delete me" });

    const deleted = await app.request(
      `/v1/captures/${capture.id}`,
      authorized({ method: "DELETE" }),
    );
    expect(deleted.status).toBe(204);
    await expect(app.request(`/v1/captures/${capture.id}`, authorized())).resolves.toMatchObject({
      status: 404,
    });

    const tombstone = await app.request(`/v1/captures/${capture.id}?deleted=true`, authorized());
    expect(tombstone.status).toBe(200);
    const tomb = (await tombstone.json()) as Record<string, unknown>;
    expect(tomb).toMatchObject({
      id: capture.id,
      deleted_at: TEST_NOW,
      deletion_token: expect.any(String),
    });
    const token = String(tomb.deletion_token);

    const wrong = await restore(`/v1/captures/${capture.id}`, "wrong");
    expect(wrong.status).toBe(409);

    const restored = await restore(`/v1/captures/${capture.id}`, token);
    expect(restored.status).toBe(200);
    await expect(restored.json()).resolves.toMatchObject({
      id: capture.id,
      deleted_at: null,
      deletion_token: null,
    });

    const again = await restore(`/v1/captures/${capture.id}`, token);
    expect(again.status).toBe(409);
  });

  it("cascades a task delete to its session and restores them together", async () => {
    const task = await created("/v1/tasks", { title: "Task with a session", first_step: "Start" });
    const session = await created("/v1/sessions", { task_id: task.id });

    const deleted = await app.request(`/v1/tasks/${task.id}`, authorized({ method: "DELETE" }));
    expect(deleted.status).toBe(204);

    const taskTombstone = await app.request(`/v1/tasks/${task.id}?deleted=true`, authorized());
    const taskTomb = (await taskTombstone.json()) as Record<string, unknown>;
    const token = String(taskTomb.deletion_token);

    const sessionTombstone = await app.request(
      `/v1/sessions/${session.id}?deleted=true`,
      authorized(),
    );
    const sessionTomb = (await sessionTombstone.json()) as Record<string, unknown>;
    expect(sessionTomb).toMatchObject({
      deleted_at: taskTomb.deleted_at,
      deletion_token: token,
      state: "ended",
      ended_at: TEST_NOW,
    });

    const independent = await restore(`/v1/sessions/${session.id}`, token);
    expect(independent.status).toBe(409);

    const restored = await restore(`/v1/tasks/${task.id}`, token);
    expect(restored.status).toBe(200);
    await expect(restored.json()).resolves.toMatchObject({
      id: task.id,
      deleted_at: null,
      deletion_token: null,
    });
    const liveSession = await app.request(`/v1/sessions/${session.id}`, authorized());
    expect(liveSession.status).toBe(200);
    await expect(liveSession.json()).resolves.toMatchObject({
      id: session.id,
      deleted_at: null,
      deletion_token: null,
      state: "ended",
    });
  });

  it("ends an active session before deleting it directly", async () => {
    const task = await created("/v1/tasks", { title: "Task", first_step: "Start" });
    const session = await created("/v1/sessions", { task_id: task.id });

    const deleted = await app.request(
      `/v1/sessions/${session.id}`,
      authorized({ method: "DELETE" }),
    );
    expect(deleted.status).toBe(204);
    await expect(app.request("/v1/sessions/active", authorized())).resolves.toMatchObject({
      status: 404,
    });

    const tombstone = await app.request(`/v1/sessions/${session.id}?deleted=true`, authorized());
    const tomb = (await tombstone.json()) as Record<string, unknown>;
    expect(tomb).toMatchObject({
      id: session.id,
      state: "ended",
      ended_at: TEST_NOW,
      deletion_token: expect.any(String),
    });

    const restored = await restore(`/v1/sessions/${session.id}`, String(tomb.deletion_token));
    expect(restored.status).toBe(200);
    await expect(restored.json()).resolves.toMatchObject({
      id: session.id,
      state: "ended",
      deleted_at: null,
      deletion_token: null,
    });
  });

  it("adds deleted records to the requested list view", async () => {
    const task = await created("/v1/tasks", {
      title: "Visible today",
      first_step: "Start",
      planned_for: "2026-12-19",
    });
    await app.request(`/v1/tasks/${task.id}`, authorized({ method: "DELETE" }));

    const hidden = await app.request("/v1/tasks?view=planned", authorized());
    await expect(hidden.json()).resolves.toMatchObject({ tasks: [] });

    const shown = await app.request("/v1/tasks?view=planned&deleted=true", authorized());
    await expect(shown.json()).resolves.toMatchObject({
      tasks: [{ id: task.id, deleted_at: TEST_NOW, deletion_token: expect.any(String) }],
    });
  });

  it("answers 404 for a missing delete and 400 for a bad restore body", async () => {
    const missingDelete = await app.request(
      `/v1/tasks/${MISSING}`,
      authorized({ method: "DELETE" }),
    );
    expect(missingDelete.status).toBe(404);

    const task = await created("/v1/tasks", { title: "Task", first_step: "Start" });
    // An omitted token is now a valid request, so a live task is refused for being live.
    const noToken = await jsonRequest(`/v1/tasks/${task.id}/restore`, "POST", {});
    expect(noToken.status).toBe(409);
    const blankToken = await restore(`/v1/tasks/${task.id}`, "");
    expect(blankToken.status).toBe(400);
    const missing = await restore(`/v1/tasks/${MISSING}`, "token");
    expect(missing.status).toBe(404);
  });

  it("restores from the trash with no token at all", async () => {
    const capture = await created("/v1/captures", { text: "Pick me out of the trash" });
    await app.request(`/v1/captures/${capture.id}`, authorized({ method: "DELETE" }));

    // The Deleted view never saw the token, so it sends none.
    const restored = await app.request(
      `/v1/captures/${capture.id}/restore`,
      authorized({ method: "POST" }),
    );

    expect(restored.status).toBe(200);
    await expect(restored.json()).resolves.toMatchObject({
      deleted_at: null,
      deletion_token: null,
    });
  });

  it("restores with no body whether or not the request claims to be JSON", async () => {
    const capture = await created("/v1/captures", { text: "No body either way" });
    await app.request(`/v1/captures/${capture.id}`, authorized({ method: "DELETE" }));

    // Sending no body is the same request whether the header is set or not, so it cannot be
    // the difference between restoring and a 400 about malformed JSON.
    const claimed = await app.request(
      `/v1/captures/${capture.id}/restore`,
      authorized({ method: "POST", headers: { "content-type": "application/json" } }),
    );
    expect(claimed.status).toBe(200);

    await app.request(`/v1/captures/${capture.id}`, authorized({ method: "DELETE" }));
    const bare = await app.request(
      `/v1/captures/${capture.id}/restore`,
      authorized({ method: "POST" }),
    );
    expect(bare.status).toBe(200);

    // A body that is there is still a body, so broken JSON is still refused.
    const broken = await app.request(
      `/v1/captures/${capture.id}/restore`,
      authorized({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not json",
      }),
    );
    expect(broken.status).toBe(400);
  });

  it("deletes a capture, a task and a session permanently, and logs each one", async () => {
    const capture = await created("/v1/captures", { text: "Gone for good" });
    const task = await created("/v1/tasks", { title: "Gone too", first_step: "Start" });
    const session = await created("/v1/sessions", { task_id: task.id });

    for (const path of [
      `/v1/sessions/${session.id}/permanent`,
      `/v1/tasks/${task.id}/permanent`,
      `/v1/captures/${capture.id}/permanent`,
    ]) {
      const res = await app.request(path, authorized({ method: "DELETE" }));
      expect(res.status).toBe(204);
      expect((await app.request(path, authorized({ method: "DELETE" }))).status).toBe(404);
    }

    // Nothing is retained, so the tombstone lookup finds nothing either.
    const tombstone = await app.request(`/v1/captures/${capture.id}?deleted=true`, authorized());
    expect(tombstone.status).toBe(404);

    const events = await adapters.db.select().from(activityEvents);
    const types = events.map((event) => event.type);
    expect(types).toContain("capture_deleted");
    expect(types).toContain("task_deleted");
    expect(types).toContain("session_deleted");

    // A vanishing tombstone is exactly what a resync marker exists to catch, and three removals
    // on one millisecond still have to leave it strictly ahead of where it was.
    const workspace = await app.request("/v1/workspace", authorized());
    await expect(workspace.json()).resolves.toMatchObject({ last_purged_at: TEST_NOW + 2 });
  });

  it("takes a live task with a running session, ending it so the log keeps the time", async () => {
    const task = await created("/v1/tasks", { title: "Running", first_step: "Start" });
    const session = await created("/v1/sessions", { task_id: task.id });

    // No soft delete first: the route removes a live row, which is the whole point of it.
    const res = await app.request(
      `/v1/tasks/${task.id}/permanent`,
      authorized({ method: "DELETE" }),
    );
    expect(res.status).toBe(204);

    expect((await app.request(`/v1/tasks/${task.id}?deleted=true`, authorized())).status).toBe(404);
    expect(
      (await app.request(`/v1/sessions/${session.id}?deleted=true`, authorized())).status,
    ).toBe(404);
    await expect(app.request("/v1/sessions/active", authorized())).resolves.toMatchObject({
      status: 404,
    });

    // The session row is gone, so session_ended is the only record that it ran at all.
    const types = (await adapters.db.select().from(activityEvents)).map((event) => event.type);
    expect(types).toContain("session_ended");
    expect(types).toContain("task_deleted");
  });

  it("takes a tombstoned row as an ordinary target rather than refusing it", async () => {
    const capture = await created("/v1/captures", { text: "Already in the trash" });
    await app.request(`/v1/captures/${capture.id}`, authorized({ method: "DELETE" }));

    const res = await app.request(
      `/v1/captures/${capture.id}/permanent`,
      authorized({ method: "DELETE" }),
    );

    expect(res.status).toBe(204);
    expect(
      (await app.request(`/v1/captures/${capture.id}?deleted=true`, authorized())).status,
    ).toBe(404);
  });

  it("runs clean-up on a request and exposes the purge marker", async () => {
    const ws = await adapters.repo.workspace(TEST_WORKSPACE);
    if (!ws) {
      throw new Error("The test workspace is missing");
    }
    await adapters.repo.updateWorkspace(TEST_WORKSPACE, { purgeAfterDays: 30 }, TEST_NOW);
    await adapters.repo.createCapture(ws, {
      id: "capture-old",
      title: null,
      text: "Old",
      source: "http",
      payload: null,
      createdAt: TEST_NOW - 40 * DAY_MS,
      updatedAt: TEST_NOW - 40 * DAY_MS,
    });
    await adapters.repo.deleteCapture(ws, "capture-old", TEST_NOW - 31 * DAY_MS);
    await adapters.repo.createCapture(ws, {
      id: "capture-payload",
      title: null,
      text: "Payload",
      source: "http",
      payload: { secret: true },
      createdAt: TEST_NOW - 50 * DAY_MS,
      updatedAt: TEST_NOW - 50 * DAY_MS,
    });

    const res = await app.request("/v1/workspace", authorized());

    await expect(res.json()).resolves.toMatchObject({ last_purged_at: TEST_NOW });
    await expect(adapters.repo.getCapture(TEST_WORKSPACE, "capture-old", true)).resolves.toBeNull();
    await expect(
      adapters.repo.getCapture(TEST_WORKSPACE, "capture-payload", false),
    ).resolves.toMatchObject({ payload: null, payloadExpiresAt: null });
  });
});
