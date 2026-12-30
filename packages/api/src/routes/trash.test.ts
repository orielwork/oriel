import { createApp } from "@api/app";
import { authorized, TEST_NOW, testAdapters } from "@api/testing";
import { activityEvents } from "@oriel/db/schema";
import { beforeEach, describe, expect, it } from "vitest";

let app: ReturnType<typeof createApp>;
let adapters: Awaited<ReturnType<typeof testAdapters>>;

beforeEach(async () => {
  adapters = await testAdapters();
  app = createApp(adapters);
});

async function created(
  path: string,
  body: unknown,
): Promise<Record<string, unknown> & { id: string }> {
  const res = await app.request(
    path,
    authorized({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  if (res.status !== 201) {
    throw new Error(`Creating ${path} failed with ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as Record<string, unknown> & { id: string };
}

const softDelete = (path: string) => app.request(path, authorized({ method: "DELETE" }));

const empty = () => app.request("/v1/trash/empty", authorized({ method: "POST" }));

describe("emptying the trash", () => {
  it("takes everything deleted and leaves everything live", async () => {
    const doomed = await created("/v1/captures", { text: "In the trash" });
    const kept = await created("/v1/captures", { text: "Still here" });
    const doomedTask = await created("/v1/tasks", { title: "Gone", first_step: "Step" });
    const keptTask = await created("/v1/tasks", { title: "Kept", first_step: "Step" });
    await softDelete(`/v1/captures/${doomed.id}`);
    await softDelete(`/v1/tasks/${doomedTask.id}`);

    const res = await empty();

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ captures: 1, tasks: 1 });
    expect((await app.request(`/v1/captures/${doomed.id}?deleted=true`, authorized())).status).toBe(
      404,
    );
    expect((await app.request(`/v1/captures/${kept.id}`, authorized())).status).toBe(200);
    expect((await app.request(`/v1/tasks/${keptTask.id}`, authorized())).status).toBe(200);
  });

  it("writes one delete event per record, as the per-row deletes do", async () => {
    const capture = await created("/v1/captures", { text: "One" });
    const other = await created("/v1/captures", { text: "Two" });
    const task = await created("/v1/tasks", { title: "Three", first_step: "Step" });
    const session = await created("/v1/sessions", { task_id: task.id });
    await softDelete(`/v1/captures/${capture.id}`);
    await softDelete(`/v1/captures/${other.id}`);
    await softDelete(`/v1/tasks/${task.id}`);

    const emptied = await empty();
    await expect(emptied.json()).resolves.toEqual({ captures: 2, tasks: 1, sessions: 1 });

    const events = await adapters.db.select().from(activityEvents);
    const types = events.map((event) => event.type);
    expect(types.filter((type) => type === "capture_deleted")).toHaveLength(2);
    expect(types.filter((type) => type === "task_deleted")).toHaveLength(1);
    // The session was soft-deleted with its task, so it goes with it and is logged in its own
    // right rather than being folded into the task's event.
    expect(events.filter((event) => event.type === "session_deleted")).toMatchObject([
      { sessionId: session.id, taskId: task.id },
    ]);
  });

  it("reserves every emptied id with a tombstone and moves the resync marker once", async () => {
    const capture = await created("/v1/captures", { text: "Reserved" });
    await softDelete(`/v1/captures/${capture.id}`);

    await empty();

    // The id is spent: re-creating under it answers with the tombstone rather than a new record.
    const again = await app.request(
      "/v1/captures",
      authorized({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: capture.id, text: "Reserved" }),
      }),
    );
    expect(again.status).toBe(409);

    const workspace = await app.request("/v1/workspace", authorized());
    await expect(workspace.json()).resolves.toMatchObject({ last_purged_at: TEST_NOW });
  });

  it("answers with zeroes on an empty trash rather than refusing", async () => {
    const res = await empty();

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ captures: 0, tasks: 0, sessions: 0 });
  });

  it("refuses a request without a token", async () => {
    await expect(app.request("/v1/trash/empty", { method: "POST" })).resolves.toMatchObject({
      status: 401,
    });
  });
});
