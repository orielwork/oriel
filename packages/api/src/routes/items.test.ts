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
    "/v1/items",
    authorized({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

const captureText = (body: string) =>
  app.request(
    "/v1/items",
    authorized({ method: "POST", headers: { "content-type": "text/plain" }, body }),
  );

const captureForm = (fields: Record<string, string>) =>
  app.request(
    "/v1/items",
    authorized({
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    }),
  );

const processItem = (id: string, body: unknown) =>
  app.request(
    `/v1/items/${id}/process`,
    authorized({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

const reopenItem = (id: string) =>
  app.request(`/v1/items/${id}/reopen`, authorized({ method: "POST" }));

describe("POST /v1/items", () => {
  it("captures JSON text and returns the item with parsed links", async () => {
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
      outcome: null,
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

  it("returns the existing item when a capture reuses its id", async () => {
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
    const list = await app.request("/v1/items", authorized());
    await expect(list.json()).resolves.toMatchObject({ items: [{ id: ITEM_ID }] });
  });

  it("treats a case-only id retry as the same item", async () => {
    const first = await captureJson({ id: ITEM_ID, text: "Original" });
    expect(first.status).toBe(201);

    const retry = await captureJson({ id: ITEM_ID.toUpperCase(), text: "Different" });
    expect(retry.status).toBe(200);
    await expect(retry.json()).resolves.toMatchObject({ id: ITEM_ID, text: "Original" });
  });

  it("accepts JSON content types with parameters", async () => {
    const res = await app.request(
      "/v1/items",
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
      "/v1/items",
      authorized({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
    );
    expect(malformed.status).toBe(400);

    const missing = await app.request(
      "/v1/items",
      authorized({ method: "POST", body: new Uint8Array([104, 105]) }),
    );
    expect(missing.status).toBe(400);

    const unsupported = await app.request(
      "/v1/items",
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

describe("GET /v1/items", () => {
  it("lists the inbox oldest first and hides other outcomes", async () => {
    await captureJson({ text: "Older", captured_at: TEST_NOW - 2000 });
    await captureJson({ text: "Newer", captured_at: TEST_NOW - 1000 });
    const processed = await captureJson({ text: "Reference" });
    const reference = (await processed.json()) as { id: string };
    await processItem(reference.id, { outcome: "reference" });

    const inbox = await app.request("/v1/items", authorized());
    expect(inbox.status).toBe(200);
    await expect(inbox.json()).resolves.toMatchObject({
      items: [
        { text: "Older", links: [] },
        { text: "Newer", links: [] },
      ],
      next_cursor: null,
    });

    const archive = await app.request("/v1/items?view=archive", authorized());
    await expect(archive.json()).resolves.toMatchObject({
      items: [{ id: reference.id, outcome: "reference", processed_at: TEST_NOW }],
    });
  });

  it("moves old unprocessed items to the archive and leaves references there", async () => {
    await captureJson({ text: "Old", captured_at: TEST_NOW - 15 * DAY });
    await captureJson({ text: "At the cutoff", captured_at: TEST_NOW - 14 * DAY });
    await captureJson({ text: "Recent" });
    const old = await app.request("/v1/items?view=archive", authorized());

    await expect(old.json()).resolves.toMatchObject({
      items: [{ text: "Old", outcome: null, links: [] }],
    });
    const inbox = await app.request("/v1/items?view=inbox", authorized());
    const body = (await inbox.json()) as { items: { text: string }[] };
    expect(body.items.map((item) => item.text)).toEqual(["At the cutoff", "Recent"]);
  });

  it("paginates with an opaque cursor", async () => {
    await captureJson({ text: "First", captured_at: TEST_NOW - 3000 });
    await captureJson({ text: "Second", captured_at: TEST_NOW - 2000 });
    await captureJson({ text: "Third", captured_at: TEST_NOW - 1000 });

    const first = await app.request("/v1/items?limit=2", authorized());
    const firstBody = (await first.json()) as {
      items: { text: string }[];
      next_cursor: string | null;
    };
    expect(firstBody.items.map((item) => item.text)).toEqual(["First", "Second"]);
    expect(firstBody.next_cursor).toEqual(expect.any(String));

    const second = await app.request(
      `/v1/items?limit=2&cursor=${encodeURIComponent(firstBody.next_cursor ?? "")}`,
      authorized(),
    );
    await expect(second.json()).resolves.toMatchObject({
      items: [{ text: "Third" }],
      next_cursor: null,
    });
  });

  it("breaks cursor ties by item id", async () => {
    await captureJson({ text: "First at the same time" });
    await captureJson({ text: "Second at the same time" });

    const first = await app.request("/v1/items?limit=1", authorized());
    const firstBody = (await first.json()) as {
      items: { text: string }[];
      next_cursor: string | null;
    };
    expect(firstBody.items.map((item) => item.text)).toEqual(["First at the same time"]);
    expect(firstBody.next_cursor).toEqual(expect.any(String));

    const second = await app.request(
      `/v1/items?limit=1&cursor=${encodeURIComponent(firstBody.next_cursor ?? "")}`,
      authorized(),
    );
    await expect(second.json()).resolves.toMatchObject({
      items: [{ text: "Second at the same time" }],
      next_cursor: null,
    });
  });

  it("treats an empty cursor as the first page", async () => {
    await captureJson({ text: "Only" });
    const res = await app.request("/v1/items?cursor=", authorized());
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ items: [{ text: "Only" }] });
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
    const res = await app.request(`/v1/items?${query}`, authorized());

    expect(res.status).toBe(400);
  });
});

describe("GET /v1/items/{id}", () => {
  it("returns the item and its tasks", async () => {
    const captured = await captureJson({
      text: "Write https://example.com",
      url: "https://example.org",
    });
    const item = (await captured.json()) as { id: string };
    await processItem(item.id, {
      outcome: "task",
      tasks: [{ title: "Draft", next_action: "Open a file" }],
    });

    const res = await app.request(`/v1/items/${item.id}`, authorized());
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      id: item.id,
      outcome: "task",
      links: ["https://example.com", "https://example.org"],
      tasks: [
        {
          item_id: item.id,
          title: "Draft",
          next_action: "Open a file",
          status: "open",
          times_carried: 0,
        },
      ],
    });
  });

  it("answers 404 for an unknown item", async () => {
    const res = await app.request("/v1/items/0193c0de-0000-7000-8000-000000000999", authorized());
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });
});

describe("POST /v1/items/{id}/process", () => {
  it("moves an item to reference, discarded or done_now and reopens it", async () => {
    for (const outcome of ["reference", "discarded", "done_now"] as const) {
      const captured = await captureJson({ text: `Item for ${outcome}` });
      const item = (await captured.json()) as { id: string };

      now = TEST_NOW + 1000;
      const processed = await processItem(item.id, { outcome });
      expect(processed.status).toBe(200);
      await expect(processed.json()).resolves.toMatchObject({
        id: item.id,
        outcome,
        processed_at: now,
        updated_at: now,
        tasks: [],
      });

      const again = await processItem(item.id, { outcome: "reference" });
      expect(again.status).toBe(409);

      now = TEST_NOW + 2000;
      const reopened = await reopenItem(item.id);
      expect(reopened.status).toBe(200);
      await expect(reopened.json()).resolves.toMatchObject({
        id: item.id,
        outcome: null,
        processed_at: null,
        updated_at: now,
        tasks: [],
      });
    }
  });

  it("creates tasks for the task outcome", async () => {
    const captured = await captureJson({ text: "A project" });
    const item = (await captured.json()) as { id: string };

    const res = await processItem(item.id, {
      outcome: "task",
      tasks: [
        {
          title: "Write the draft",
          next_action: "Open the notes",
          trigger: "morning",
          deadline: "2026-12-20",
          planned_for: "2026-12-21",
        },
        { title: "Send it" },
      ],
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { tasks: Record<string, unknown>[] };
    expect(body.tasks).toHaveLength(2);
    expect(body.tasks[0]).toEqual({
      id: expect.any(String),
      item_id: item.id,
      title: "Write the draft",
      next_action: "Open the notes",
      trigger: "morning",
      deadline: "2026-12-20",
      planned_for: "2026-12-21",
      rank: expect.any(String),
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
      next_action: "Send it",
      trigger: null,
      deadline: null,
      planned_for: null,
    });
    expect(body.tasks[0]?.id).not.toBe(body.tasks[1]?.id);

    const again = await processItem(item.id, {
      outcome: "task",
      tasks: [{ title: "Another" }],
    });
    expect(again.status).toBe(409);
    expect((await reopenItem(item.id)).status).toBe(409);
  });

  it("refuses reopening an item still in the inbox", async () => {
    const captured = await captureJson({ text: "Inbox item" });
    const item = (await captured.json()) as { id: string };
    expect((await reopenItem(item.id)).status).toBe(409);
  });

  it.each([
    [{ outcome: "task" }],
    [{ outcome: "task", tasks: [] }],
    [{ outcome: "reference", tasks: [{ title: "Nope" }] }],
    [{ outcome: "task", tasks: [{ title: "   " }] }],
    [{ outcome: "task", tasks: [{ title: "Okay", next_action: " " }] }],
    [{ outcome: "task", tasks: [{ title: "a\u0000b" }] }],
    [{ outcome: "task", tasks: [{ title: "Okay", next_action: "a\u0000b" }] }],
    [{ outcome: "task", tasks: [{ title: "Okay", deadline: "next week" }] }],
    [{ outcome: "nonsense" }],
    [{ outcome: "reference", extra: true }],
  ])("refuses %j", async (body) => {
    const captured = await captureJson({ text: "An item" });
    const item = (await captured.json()) as { id: string };

    const res = await processItem(item.id, body);

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("requires a JSON content type", async () => {
    const captured = await captureJson({ text: "An item" });
    const item = (await captured.json()) as { id: string };
    const res = await app.request(
      `/v1/items/${item.id}/process`,
      authorized({ method: "POST", body: JSON.stringify({ outcome: "reference" }) }),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("answers 404 for an unknown item", async () => {
    const res = await processItem("0193c0de-0000-7000-8000-000000000999", {
      outcome: "reference",
    });
    expect(res.status).toBe(404);
  });
});

describe("POST /v1/items/{id}/reopen", () => {
  it("answers 404 for an unknown item", async () => {
    const res = await reopenItem("0193c0de-0000-7000-8000-000000000999");
    expect(res.status).toBe(404);
  });
});
