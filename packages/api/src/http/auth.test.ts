import { createApp } from "@api/app";
import { authorized, testAdapters } from "@api/testing";
import { beforeEach, describe, expect, it } from "vitest";

let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  app = createApp(await testAdapters());
});

describe("authentication", () => {
  it("lets health through without a token", async () => {
    expect((await app.request("/v1/health")).status).toBe(200);
  });

  it("refuses a request without a token, as a problem document", async () => {
    const res = await app.request("/v1/workspace");

    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(res.headers.get("www-authenticate")).toContain("Bearer");
    await expect(res.json()).resolves.toMatchObject({
      status: 401,
      instance: "/v1/workspace",
      request_id: expect.any(String),
    });
  });

  it("refuses a wrong token", async () => {
    const res = await app.request("/v1/workspace", {
      headers: { authorization: "Bearer not-the-token" },
    });

    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toMatchObject({ detail: "The token is not valid" });
  });

  it("refuses an Authorization header that isn't a bearer token", async () => {
    const res = await app.request("/v1/workspace", {
      headers: { authorization: "Basic dXNlcjpwYXNz" },
    });

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("lets the OpenAPI document through without a token", async () => {
    expect((await app.request("/v1/openapi.json")).status).toBe(200);
  });

  it("keeps unknown routes behind the token", async () => {
    expect((await app.request("/v1/nope")).status).toBe(401);
  });

  it("lets the right token through", async () => {
    expect((await app.request("/v1/workspace", authorized())).status).toBe(200);
  });
});
