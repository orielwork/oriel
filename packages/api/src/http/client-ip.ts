import type { AppEnv } from "@api/http/env";
import type { Context } from "hono";
import type { GetConnInfo } from "hono/conninfo";

export function createClientIp(hops: number, getConnInfo?: GetConnInfo) {
  return (c: Context<AppEnv>): string => {
    if (hops > 0) {
      const chain = (c.req.header("x-forwarded-for") ?? "")
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);
      const forwarded = chain[chain.length - hops];
      if (forwarded !== undefined) {
        return forwarded;
      }
    }

    return getConnInfo?.(c).remote.address ?? "";
  };
}
