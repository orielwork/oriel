import { createApp } from "@api/app";
import { authorized, TEST_NOW, TEST_WORKSPACE, testAdapters } from "@api/testing";
import { beforeEach, describe, expect, it } from "vitest";

let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  app = createApp(await testAdapters());
});

const patch = (body: unknown) =>
  app.request(
    "/v1/workspace",
    authorized({
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

describe("GET /v1/workspace", () => {
  it("returns the workspace with its defaults", async () => {
    const res = await app.request("/v1/workspace", authorized());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      id: TEST_WORKSPACE,
      name: "My Workspace",
      time_zone: "UTC",
      current_day: "2026-12-19",
      day_start_hour: 4,
      older_after_days: 14,
      purge_after_days: null,
      payload_retention_days: 30,
      focus_minutes: 25,
      focus_check_in_minutes: 60,
      check_in_grace_minutes: 10,
      abandon_after_minutes: 30,
      break_minutes: 5,
      longer_breaks: true,
      last_purged_at: null,
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
    });
  });
});

describe("PATCH /v1/workspace", () => {
  it("changes the settings it is given and keeps the rest", async () => {
    const res = await patch({ time_zone: "Africa/Accra", day_start_hour: 5 });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      time_zone: "Africa/Accra",
      day_start_hour: 5,
      older_after_days: 14,
    });
    expect(await (await app.request("/v1/workspace", authorized())).json()).toMatchObject({
      time_zone: "Africa/Accra",
      day_start_hour: 5,
    });
  });

  it("changes the focus limits, which is the only place they are set", async () => {
    const res = await patch({
      focus_minutes: 30,
      focus_check_in_minutes: 45,
      check_in_grace_minutes: 5,
      abandon_after_minutes: 20,
      break_minutes: 12,
      longer_breaks: false,
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      focus_minutes: 30,
      focus_check_in_minutes: 45,
      check_in_grace_minutes: 5,
      abandon_after_minutes: 20,
      break_minutes: 12,
      longer_breaks: false,
    });
  });

  it("returns the workspace unchanged for an empty change", async () => {
    const res = await patch({});

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ time_zone: "UTC", updated_at: TEST_NOW });
  });

  it("renames the workspace and trims the name", async () => {
    const res = await patch({ name: " Home " });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ name: "Home" });
    expect(await (await app.request("/v1/workspace", authorized())).json()).toMatchObject({
      name: "Home",
    });
  });

  it.each([
    [{ name: "" }, "name"],
    [{ name: "   " }, "name"],
    [{ name: "x".repeat(101) }, "name"],
    [{ time_zone: "Mars/Olympus_Mons" }, "time_zone"],
    [{ day_start_hour: 24 }, "day_start_hour"],
    [{ older_after_days: 0 }, "older_after_days"],
    [{ purge_after_days: 1.5 }, "purge_after_days"],
    [{ focus_minutes: 0 }, "focus_minutes"],
    [{ abandon_after_minutes: 1441 }, "abandon_after_minutes"],
    [{ break_minutes: 0 }, "break_minutes"],
    [{ admin: true }, "admin"],
  ])("refuses %j", async (body, field) => {
    const res = await patch(body);

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    await expect(res.json()).resolves.toMatchObject({ detail: expect.stringContaining(field) });
  });

  it("refuses a PATCH without a JSON content type", async () => {
    const responses = await Promise.all([
      app.request(
        "/v1/workspace",
        authorized({ method: "PATCH", body: JSON.stringify({ day_start_hour: 5 }) }),
      ),
      app.request("/v1/workspace", authorized({ method: "PATCH" })),
      app.request(
        "/v1/workspace",
        authorized({
          method: "PATCH",
          headers: { "content-type": "text/plain" },
          body: JSON.stringify({ day_start_hour: 5 }),
        }),
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(400);
      expect(res.headers.get("content-type")).toContain("application/problem+json");
    }
  });

  it.each([
    ["a Headers instance", new Headers({ "content-type": "application/json" })],
    ["a list of pairs", [["content-type", "application/json"]] as [string, string][]],
  ])("keeps %s headers", async (_label, headers) => {
    const res = await app.request(
      "/v1/workspace",
      authorized({ method: "PATCH", headers, body: JSON.stringify({ day_start_hour: 5 }) }),
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ day_start_hour: 5 });
  });

  it("refuses a body that isn't JSON", async () => {
    const res = await app.request(
      "/v1/workspace",
      authorized({ method: "PATCH", headers: { "content-type": "application/json" }, body: "{" }),
    );

    expect(res.status).toBe(400);
  });
});
