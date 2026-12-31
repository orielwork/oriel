import { consoleLogger } from "@worker/logger";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.restoreAllMocks());

describe("consoleLogger", () => {
  it("writes one object per line, with what its parent was bound to", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    consoleLogger().child({ request_id: "r-1" }).info({ status: 200 }, "request");

    expect(info).toHaveBeenCalledExactlyOnceWith({
      level: "info",
      request_id: "r-1",
      status: 200,
      msg: "request",
    });
  });

  it("spells an error out, and what caused it", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    consoleLogger().error({ err: new Error("outer", { cause: new Error("inner") }) });

    expect(error.mock.calls[0]?.[0]).toMatchObject({
      err: { message: "outer", cause: { message: "inner" } },
    });
  });
});
