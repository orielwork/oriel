import { nullLogger } from "@oriel/core";
import { createAdapters, uuidV7Ids } from "@server/adapters";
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

describe("createAdapters", () => {
  it("wires the clock, the ids and the logger together", () => {
    const adapters = createAdapters(nullLogger);

    expect(adapters.clock.now()).toBeGreaterThan(1_700_000_000_000);
    expect(adapters.ids.next()).toMatch(UUID_V7);
    expect(adapters.logger).toBe(nullLogger);
  });
});
