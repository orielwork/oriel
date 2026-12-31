import { createAdapters, staticTokenAuthenticator, uuidV7Ids } from "@api/adapters";
import { nullLogger, type Repository } from "@oriel/core";
import { describe, expect, it } from "vitest";

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("uuidV7Ids", () => {
  it("generates version 7 uuids", () => {
    expect(uuidV7Ids.next()).toMatch(UUID_V7);
  });

  it("generates ids that sort by creation order", () => {
    const ids = Array.from({ length: 500 }, () => uuidV7Ids.next());

    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
  });
});

describe("staticTokenAuthenticator", () => {
  const auth = staticTokenAuthenticator("the-token", "ws-1");

  it("maps the configured token to the workspace", async () => {
    await expect(auth.workspaceFor("the-token")).resolves.toBe("ws-1");
  });

  it("refuses any other token, including a prefix of the right one", async () => {
    await expect(auth.workspaceFor("not-the-token")).resolves.toBeNull();
    await expect(auth.workspaceFor("the-tok")).resolves.toBeNull();
    await expect(auth.workspaceFor("")).resolves.toBeNull();
  });

  it("refuses everything when no token is configured", async () => {
    for (const token of [() => undefined, ""]) {
      const open = staticTokenAuthenticator(token, "ws-1");
      await expect(open.workspaceFor("")).resolves.toBeNull();
      await expect(open.workspaceFor("undefined")).resolves.toBeNull();
    }
  });

  it("follows a token that changes while it runs", async () => {
    let token = "old";
    const rotated = staticTokenAuthenticator(() => token, "ws-1");
    await expect(rotated.workspaceFor("old")).resolves.toBe("ws-1");

    token = "new";

    await expect(rotated.workspaceFor("old")).resolves.toBeNull();
    await expect(rotated.workspaceFor("new")).resolves.toBe("ws-1");
  });

  it("asks for the workspace only once the token is right", async () => {
    let asked = 0;
    const lazy = staticTokenAuthenticator("the-token", async () => {
      asked += 1;
      return "ws-1";
    });

    await expect(lazy.workspaceFor("wrong")).resolves.toBeNull();
    expect(asked).toBe(0);
    await expect(lazy.workspaceFor("the-token")).resolves.toBe("ws-1");
  });
});

describe("createAdapters", () => {
  it("adds the system clock and uuid ids to the parts it is given", () => {
    const repo = {} as Repository;
    const auth = staticTokenAuthenticator("the-token", "ws-1");
    const adapters = createAdapters({ logger: nullLogger, repo, auth });

    expect(adapters.clock.now()).toBeGreaterThan(1_700_000_000_000);
    expect(adapters.ids.next()).toMatch(UUID_V7);
    expect(adapters).toMatchObject({ logger: nullLogger, repo, auth });
  });
});
