import type { Server } from "bun";
import type { GetConnInfo } from "hono/conninfo";

export const getConnInfo: GetConnInfo = (c) => {
  const address = (c.env as Server<undefined> | undefined)?.requestIP?.(c.req.raw);

  if (!address) {
    return { remote: {} };
  }

  return {
    remote: {
      transport: "tcp",
      address: address.address,
      addressType: address.family === "IPv6" ? "IPv6" : "IPv4",
      port: address.port,
    },
  };
};
