import { createApp } from "@api/app";
import { authorized, TEST_NOW, testAdapters } from "@api/testing";
import { beforeEach, describe, expect, it } from "vitest";

const DAY = 86_400_000;
const ITEM_ID = "0193c0de-0000-7000-8000-0000000000aa";

let app: ReturnType<typeof createApp>;
let now: number;

beforeEach(async () => {
  now = TEST_NOW;
  const adapters = await testAdapters();
  adapters.clock = { now: () => now };
  app = createApp(adapters);
});

const captureJson = (body: unknown) =>
  app.request(
    "/v1/captures",
    authorized({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

const captureText = (body: string) =>
  app.request(
    "/v1/captures",
    authorized({ method: "POST", headers: { "content-type": "text/plain" }, body }),
  );

const captureForm = (fields: Record<string, string>) =>
  app.request(
    "/v1/captures",
    authorized({
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    }),
  );

const processCapture = (id: string, body: unknown) =>
  app.request(
    `/v1/captures/${id}/process`,
    authorized({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

const reopenCapture = (id: string) =>
  app.request(`/v1/captures/${id}/reopen`, authorized({ method: "POST" }));

describe("POST /v1/captures", () => {
  it("captures JSON text and returns the capture with parsed links", async () => {
    const res = await captureJson({
      text: "Read https://example.com/a and https://example.com/a again",
      payload: { shared: true },
    });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toEqual({
      id: "0193c0de-0000-7000-8000-000000000001",
      text: "Read https://example.com/a and https://example.com/a again",
      source: "http",
      payload: { shared: true },
      payload_expires_at: null,
      title: null,
      processed_at: null,
      deleted_at: null,
      deletion_token: null,
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
      links: ["https://example.com/a"],
    });
  });

  it("appends a url on a new line and validates it", async () => {
    const res = await captureJson({ text: "Read this", url: "https://example.com/x" });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      text: "Read this\nhttps://example.com/x",
      links: ["https://example.com/x"],
    });

    const duplicate = await captureJson({
      text: "See https://example.com/x.",
      url: "https://example.com/x",
    });
    expect(duplicate.status).toBe(201);
    await expect(duplicate.json()).resolves.toMatchObject({
      text: "See https://example.com/x.",
      links: ["https://example.com/x"],
    });
  });

  it("uses the url alone when text is empty", async () => {
    const res = await captureJson({ text: "", url: "http://example.com" });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      text: "http://example.com",
      links: ["http://example.com"],
    });
  });

  it.each([
    [{}],
    [{ text: "" }],
    [{ text: "   " }],
    [{ url: "ftp://example.com" }],
    [{ url: "example.com" }],
    [{ url: "/path" }],
    [{ url: "http://" }],
    [{ text: 5 }],
    [{ id: "not-a-uuid", text: "hello" }],
    [{ id: "550e8400-e29b-41d4-a716-446655440000", text: "hello" }],
    [{ text: "hello", admin: true }],
  ])("refuses %j", async (body) => {
    const res = await captureJson(body);

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("captures plain text", async () => {
    const res = await captureText("A thought\nhttps://example.com");

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      text: "A thought\nhttps://example.com",
      source: "http",
      links: ["https://example.com"],
    });
  });

  it("captures form fields", async () => {
    const res = await captureForm({
      text: "From a form",
      url: "https://example.com/form",
      source: "share",
      captured_at: String(TEST_NOW - 1000),
    });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      text: "From a form\nhttps://example.com/form",
      source: "share",
      created_at: TEST_NOW - 1000,
      updated_at: TEST_NOW,
      links: ["https://example.com/form"],
    });
  });

  it("treats empty optional form fields as omitted", async () => {
    const res = await captureForm({ text: "Just text", url: "", id: "", captured_at: "" });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({ text: "Just text", source: "http" });
  });

  it("accepts a signed past form timestamp", async () => {
    const res = await captureForm({ text: "Past", captured_at: "-1000" });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({ created_at: -1000, updated_at: TEST_NOW });
  });

  it("keeps a captured_at in the past and clamps up to five minutes of skew", async () => {
    const past = await captureJson({ text: "Past", captured_at: TEST_NOW - 10_000 });
    await expect(past.json()).resolves.toMatchObject({
      created_at: TEST_NOW - 10_000,
      updated_at: TEST_NOW,
    });

    const skewed = await captureJson({ text: "Skewed", captured_at: TEST_NOW + 5 * 60_000 });
    await expect(skewed.json()).resolves.toMatchObject({
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
    });

    const tooFar = await captureJson({ text: "Future", captured_at: TEST_NOW + 5 * 60_000 + 1 });
    expect(tooFar.status).toBe(400);

    const outOfRange = await captureJson({ text: "Old", captured_at: -8640000000000001 });
    expect(outOfRange.status).toBe(400);
  });

  it("returns the existing capture when a capture reuses its id", async () => {
    const first = await captureJson({ id: ITEM_ID, text: "Original" });
    expect(first.status).toBe(201);

    now = TEST_NOW + 5000;
    const retry = await captureJson({ id: ITEM_ID, text: "Different" });

    expect(retry.status).toBe(200);
    await expect(retry.json()).resolves.toMatchObject({
      id: ITEM_ID,
      text: "Original",
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
    });
    const list = await app.request("/v1/captures", authorized());
    await expect(list.json()).resolves.toMatchObject({ captures: [{ id: ITEM_ID }] });
  });

  it("treats a case-only id retry as the same capture", async () => {
    const first = await captureJson({ id: ITEM_ID, text: "Original" });
    expect(first.status).toBe(201);

    const retry = await captureJson({ id: ITEM_ID.toUpperCase(), text: "Different" });
    expect(retry.status).toBe(200);
    await expect(retry.json()).resolves.toMatchObject({ id: ITEM_ID, text: "Original" });
  });

  it("accepts JSON content types with parameters", async () => {
    const res = await app.request(
      "/v1/captures",
      authorized({
        method: "POST",
        headers: { "content-type": "application/json ; charset=utf-8" },
        body: JSON.stringify({ text: "Hello" }),
      }),
    );
    expect(res.status).toBe(201);
  });

  it("refuses malformed JSON, unsupported content types and missing content types", async () => {
    const malformed = await app.request(
      "/v1/captures",
      authorized({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
    );
    expect(malformed.status).toBe(400);

    const missing = await app.request(
      "/v1/captures",
      authorized({ method: "POST", body: new Uint8Array([104, 105]) }),
    );
    expect(missing.status).toBe(400);

    const unsupported = await app.request(
      "/v1/captures",
      authorized({
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: "hello",
      }),
    );
    expect(unsupported.status).toBe(400);
    expect(unsupported.headers.get("content-type")).toContain("application/problem+json");
  });
});

describe("GET /v1/captures", () => {
  it("lists the inbox oldest first and keeps processed captures out of it", async () => {
    await captureJson({ text: "Older", captured_at: TEST_NOW - 2000 });
    await captureJson({ text: "Newer", captured_at: TEST_NOW - 1000 });
    const captured = await captureJson({ text: "Dealt with" });
    const dismissed = (await captured.json()) as { id: string };
    await processCapture(dismissed.id, {});

    const inbox = await app.request("/v1/captures", authorized());
    expect(inbox.status).toBe(200);
    await expect(inbox.json()).resolves.toMatchObject({
      captures: [
        { text: "Older", links: [] },
        { text: "Newer", links: [] },
      ],
      next_cursor: null,
    });

    const processed = await app.request("/v1/captures?view=processed", authorized());
    await expect(processed.json()).resolves.toMatchObject({
      captures: [{ id: dismissed.id, processed_at: TEST_NOW }],
    });
  });

  it("reads Processed and the trash newest first, because neither is a queue to drain", async () => {
    const ids: string[] = [];
    for (const offset of [4000, 3000, 2000, 1000]) {
      const captured = await captureJson({ text: `At ${offset}`, captured_at: TEST_NOW - offset });
      ids.push(((await captured.json()) as { id: string }).id);
    }
    for (const id of ids) {
      await processCapture(id, {});
    }
    await app.request(`/v1/captures/${ids[0]}`, authorized({ method: "DELETE" }));
    await app.request(`/v1/captures/${ids[1]}`, authorized({ method: "DELETE" }));

    const processed = await app.request("/v1/captures?view=processed", authorized());
    const processedBody = (await processed.json()) as { captures: { text: string }[] };
    expect(processedBody.captures.map((capture) => capture.text)).toEqual(["At 1000", "At 2000"]);

    const deleted = await app.request("/v1/captures?view=deleted", authorized());
    const deletedBody = (await deleted.json()) as { captures: { text: string }[] };
    expect(deletedBody.captures.map((capture) => capture.text)).toEqual(["At 3000", "At 4000"]);
  });

  it("moves unprocessed captures past the cutoff into the older list", async () => {
    await captureJson({ text: "Older still", captured_at: TEST_NOW - 20 * DAY });
    await captureJson({ text: "Old", captured_at: TEST_NOW - 15 * DAY });
    await captureJson({ text: "At the cutoff", captured_at: TEST_NOW - 14 * DAY });
    await captureJson({ text: "Recent" });
    const old = await app.request("/v1/captures?view=older", authorized());

    const oldBody = (await old.json()) as { captures: { text: string; processed_at: null }[] };
    expect(oldBody.captures.map((capture) => capture.text)).toEqual(["Older still", "Old"]);
    expect(oldBody.captures.every((capture) => capture.processed_at === null)).toBe(true);
    const inbox = await app.request("/v1/captures?view=inbox", authorized());
    const body = (await inbox.json()) as { captures: { text: string }[] };
    expect(body.captures.map((capture) => capture.text)).toEqual(["At the cutoff", "Recent"]);
  });

  it("paginates with an opaque cursor", async () => {
    await captureJson({ text: "First", captured_at: TEST_NOW - 3000 });
    await captureJson({ text: "Second", captured_at: TEST_NOW - 2000 });
    await captureJson({ text: "Third", captured_at: TEST_NOW - 1000 });

    const first = await app.request("/v1/captures?limit=2", authorized());
    const firstBody = (await first.json()) as {
      captures: { text: string }[];
      next_cursor: string | null;
    };
    expect(firstBody.captures.map((capture) => capture.text)).toEqual(["First", "Second"]);
    expect(firstBody.next_cursor).toEqual(expect.any(String));

    const second = await app.request(
      `/v1/captures?limit=2&cursor=${encodeURIComponent(firstBody.next_cursor ?? "")}`,
      authorized(),
    );
    await expect(second.json()).resolves.toMatchObject({
      captures: [{ text: "Third" }],
      next_cursor: null,
    });
  });

  it("breaks cursor ties by capture id", async () => {
    await captureJson({ text: "First at the same time" });
    await captureJson({ text: "Second at the same time" });

    const first = await app.request("/v1/captures?limit=1", authorized());
    const firstBody = (await first.json()) as {
      captures: { text: string }[];
      next_cursor: string | null;
    };
    expect(firstBody.captures.map((capture) => capture.text)).toEqual(["First at the same time"]);
    expect(firstBody.next_cursor).toEqual(expect.any(String));

    const second = await app.request(
      `/v1/captures?limit=1&cursor=${encodeURIComponent(firstBody.next_cursor ?? "")}`,
      authorized(),
    );
    await expect(second.json()).resolves.toMatchObject({
      captures: [{ text: "Second at the same time" }],
      next_cursor: null,
    });
  });

  it("treats an empty cursor as the first page", async () => {
    await captureJson({ text: "Only" });
    const res = await app.request("/v1/captures?cursor=", authorized());
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ captures: [{ text: "Only" }] });
  });

  it.each([
    "view=lost",
    "limit=0",
    "limit=201",
    "limit=wat",
    "cursor=bad",
    "cursor=v1:1:",
    "cursor=v1::id",
    "cursor=v1:notanint:id",
    "deleted=yes",
  ])("refuses %s", async (query) => {
    const res = await app.request(`/v1/captures?${query}`, authorized());

    expect(res.status).toBe(400);
  });
});

describe("GET /v1/captures/{id}", () => {
  it("returns the capture with its links and nothing about any task", async () => {
    const captured = await captureJson({
      text: "Write https://example.com",
      url: "https://example.org",
    });
    const capture = (await captured.json()) as { id: string };
    await processCapture(capture.id, {
      tasks: [{ title: "Draft", first_step: "Open a file" }],
    });

    const res = await app.request(`/v1/captures/${capture.id}`, authorized());
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      id: capture.id,
      processed_at: TEST_NOW,
      links: ["https://example.com", "https://example.org"],
    });
    expect(body).not.toHaveProperty("tasks");
  });

  it("answers 404 for an unknown capture", async () => {
    const res = await app.request(
      "/v1/captures/0193c0de-0000-7000-8000-000000000999",
      authorized(),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });
});

describe("POST /v1/captures/{id}/process", () => {
  it("dismisses a capture by processing it into no tasks, then reopens it", async () => {
    const captured = await captureJson({ text: "Nothing to do" });
    const capture = (await captured.json()) as { id: string };

    now = TEST_NOW + 1000;
    const processed = await processCapture(capture.id, {});
    expect(processed.status).toBe(200);
    await expect(processed.json()).resolves.toMatchObject({
      capture: { id: capture.id, processed_at: now, updated_at: now },
      tasks: [],
    });

    const again = await processCapture(capture.id, {});
    expect(again.status).toBe(409);

    now = TEST_NOW + 2000;
    const reopened = await reopenCapture(capture.id);
    expect(reopened.status).toBe(200);
    await expect(reopened.json()).resolves.toMatchObject({
      id: capture.id,
      processed_at: null,
      updated_at: now,
    });
  });

  it("converts a capture into tasks, each with its own first step", async () => {
    const captured = await captureJson({ text: "A project" });
    const capture = (await captured.json()) as { id: string };

    const res = await processCapture(capture.id, {
      tasks: [
        {
          title: "Write the draft",
          description: "What the capture said",
          first_step: "Open the notes",
          deadline: "2026-12-20",
        },
        { title: "Send it", first_step: "Attach the file" },
      ],
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { tasks: Record<string, unknown>[] };
    expect(body.tasks).toHaveLength(2);
    expect(body.tasks[0]).toEqual({
      id: expect.any(String),
      title: "Write the draft",
      description: "What the capture said",
      next_action: "Open the notes",
      trigger: null,
      deadline: "2026-12-20",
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
    expect(body.tasks[1]).toMatchObject({
      title: "Send it",
      next_action: "Attach the file",
      description: null,
      trigger: null,
      deadline: null,
      planned_for: null,
    });
    expect(body.tasks[0]?.id).not.toBe(body.tasks[1]?.id);

    const again = await processCapture(capture.id, {
      tasks: [{ title: "Another", first_step: "x" }],
    });
    expect(again.status).toBe(409);
    expect((await reopenCapture(capture.id)).status).toBe(200);
  });

  it("records a job already done as a completed task", async () => {
    const captured = await captureJson({ text: "Reply to the landlord" });
    const capture = (await captured.json()) as { id: string };

    const res = await processCapture(capture.id, {
      tasks: [
        {
          title: "Reply to the landlord",
          first_step: "Send the reply",
          already_done: true,
        },
      ],
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      tasks: [{ status: "done", completed_at: TEST_NOW, next_action: null }],
    });
  });

  it("takes an already-done task with no first step, and refuses an open one without", async () => {
    const captured = await captureJson({ text: "Took the bins out" });
    const capture = (await captured.json()) as { id: string };

    const refused = await processCapture(capture.id, {
      tasks: [{ title: "Took the bins out" }],
    });
    expect(refused.status).toBe(400);

    const res = await processCapture(capture.id, {
      tasks: [{ title: "Took the bins out", already_done: true }],
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { tasks: Array<{ id: string }> };
    expect(body.tasks[0]).toMatchObject({
      status: "done",
      completed_at: TEST_NOW,
      next_action: null,
    });

    // next_action being null only says nothing is outstanding, so read the steps themselves.
    const steps = await app.request(`/v1/tasks/${body.tasks[0]?.id}/steps`, authorized());
    await expect(steps.json()).resolves.toEqual({ steps: [] });
  });

  it("adds the text the user kept below a chosen task's description", async () => {
    const created = await app.request(
      "/v1/tasks",
      authorized({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Reply to the landlord",
          description: "The old context",
          first_step: "Draft it",
        }),
      }),
    );
    const task = (await created.json()) as { id: string };
    const captured = await captureJson({ text: "Also mention the broken tap, and the window" });
    const capture = (await captured.json()) as { id: string };

    now = TEST_NOW + 1000;
    const res = await processCapture(capture.id, {
      task_id: task.id,
      description: "Also mention the broken tap",
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      capture: { id: capture.id, processed_at: now },
      tasks: [],
      replaced: { task_id: task.id, previous_description: "The old context" },
    });
    const read = await app.request(`/v1/tasks/${task.id}`, authorized());
    await expect(read.json()).resolves.toMatchObject({
      description: "The old context\n\nAlso mention the broken tap",
      next_action: "Draft it",
    });
  });

  it("names a task that had no description so an undo can clear it again", async () => {
    const created = await app.request(
      "/v1/tasks",
      authorized({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Bare task", first_step: "Start" }),
      }),
    );
    const task = (await created.json()) as { id: string };
    const captured = await captureJson({ text: "Some context" });
    const capture = (await captured.json()) as { id: string };

    const res = await processCapture(capture.id, {
      task_id: task.id,
      description: "Some context",
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      replaced: { task_id: task.id, previous_description: null },
    });
    const read = await app.request(`/v1/tasks/${task.id}`, authorized());
    await expect(read.json()).resolves.toMatchObject({ description: "Some context" });
  });

  it("names no replaced description when processing only makes tasks", async () => {
    const captured = await captureJson({ text: "A project" });
    const capture = (await captured.json()) as { id: string };

    const res = await processCapture(capture.id, {
      tasks: [{ title: "Do it", first_step: "Start" }],
    });

    await expect(res.json()).resolves.toMatchObject({ replaced: null });
  });

  it("answers 404 when the task the text was addressed to does not exist", async () => {
    const captured = await captureJson({ text: "Where does this go" });
    const capture = (await captured.json()) as { id: string };

    const res = await processCapture(capture.id, {
      task_id: "0193c0de-0000-7000-8000-000000000999",
      description: "Anything",
    });

    expect(res.status).toBe(404);
    const read = await app.request(`/v1/captures/${capture.id}`, authorized());
    await expect(read.json()).resolves.toMatchObject({ processed_at: null });
  });

  it("refuses reopening a capture that was never processed", async () => {
    const captured = await captureJson({ text: "Inbox capture" });
    const capture = (await captured.json()) as { id: string };
    expect((await reopenCapture(capture.id)).status).toBe(409);
  });

  it.each([
    [{ tasks: [{ title: "Nope" }] }],
    [{ tasks: [{ title: "   ", first_step: "Start" }] }],
    [{ tasks: [{ title: "Okay", first_step: " " }] }],
    [{ tasks: [{ title: "a\u0000b", first_step: "Start" }] }],
    [{ tasks: [{ title: "Okay", first_step: "a\u0000b" }] }],
    [{ tasks: [{ title: "Okay", first_step: "Start", deadline: "next week" }] }],
    [{ tasks: [{ title: "Okay", first_step: "Start", planned_for: "2026-12-20" }] }],
    [{ tasks: [{ title: "Okay", first_step: "Start", extra: true }] }],
    [{ outcome: "reference" }],
    [{ extra: true }],
    [{ task_id: "0193c0de-0000-7000-8000-000000000001" }],
    [{ task_id: "not-a-uuid", description: "Text" }],
    [{ task_id: "0193c0de-0000-7000-8000-000000000001", description: "a\u0000b" }],
    [
      {
        task_id: "0193c0de-0000-7000-8000-000000000001",
        description: "Text",
        tasks: [{ title: "Okay", first_step: "Start" }],
      },
    ],
  ])("refuses %j", async (body) => {
    const captured = await captureJson({ text: "A capture" });
    const capture = (await captured.json()) as { id: string };

    const res = await processCapture(capture.id, body);

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("requires a JSON content type", async () => {
    const captured = await captureJson({ text: "A capture" });
    const capture = (await captured.json()) as { id: string };
    const res = await app.request(
      `/v1/captures/${capture.id}/process`,
      authorized({ method: "POST", body: JSON.stringify({}) }),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("answers 404 for an unknown capture", async () => {
    const res = await processCapture("0193c0de-0000-7000-8000-000000000999", {});
    expect(res.status).toBe(404);
  });
});

describe("POST /v1/captures/clear-processed", () => {
  const clearProcessed = (query = "") =>
    app.request(`/v1/captures/clear-processed${query}`, authorized({ method: "POST" }));

  const processedCapture = async (text: string, at: number) => {
    const captured = await captureJson({ text, captured_at: at });
    const capture = (await captured.json()) as { id: string };
    now = at;
    await processCapture(capture.id, {});
    now = TEST_NOW;
    return capture.id;
  };

  it("moves every processed capture to the trash and answers with the undo token", async () => {
    const cleared = await processedCapture("Dealt with", TEST_NOW - DAY);
    const captured = await captureJson({ text: "Still waiting" });
    const waiting = (await captured.json()) as { id: string };

    const res = await clearProcessed();

    expect(res.status).toBe(200);
    const body = (await res.json()) as { cleared: number; deletion_token: string };
    expect(body.cleared).toBe(1);

    const processed = await app.request("/v1/captures?view=processed", authorized());
    await expect(processed.json()).resolves.toMatchObject({ captures: [] });
    const trash = await app.request("/v1/captures?view=deleted", authorized());
    await expect(trash.json()).resolves.toMatchObject({ captures: [{ id: cleared }] });
    const inbox = await app.request("/v1/captures", authorized());
    await expect(inbox.json()).resolves.toMatchObject({ captures: [{ id: waiting.id }] });

    const restored = await app.request(
      `/v1/captures/${cleared}/restore`,
      authorized({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deletion_token: body.deletion_token }),
      }),
    );
    expect(restored.status).toBe(200);
  });

  it("keeps the receipts of work just done when given a before date", async () => {
    const old = await processedCapture("Dealt with last week", TEST_NOW - 7 * DAY);
    const today = await processedCapture("Done just now", TEST_NOW);

    const res = await clearProcessed("?before=2026-12-19");

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ cleared: 1 });
    const processed = await app.request("/v1/captures?view=processed", authorized());
    await expect(processed.json()).resolves.toMatchObject({ captures: [{ id: today }] });
    const trash = await app.request("/v1/captures?view=deleted", authorized());
    await expect(trash.json()).resolves.toMatchObject({ captures: [{ id: old }] });
  });

  it("answers with nothing cleared and no token when Processed is empty", async () => {
    const res = await clearProcessed();

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ cleared: 0, deletion_token: null });
  });

  it("refuses a before value that is not a date", async () => {
    const res = await clearProcessed("?before=last%20week");

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });
});

describe("POST /v1/captures/{id}/reopen", () => {
  it("answers 404 for an unknown capture", async () => {
    const res = await reopenCapture("0193c0de-0000-7000-8000-000000000999");
    expect(res.status).toBe(404);
  });
});
