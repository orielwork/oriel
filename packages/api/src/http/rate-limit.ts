import type { AppEnv } from "@api/http/env";
import { problem, titleFor } from "@api/http/problem";
import type { Context, MiddlewareHandler } from "hono";
import { RateLimiterMemory, type RateLimiterRes } from "rate-limiter-flexible";

export interface RateLimitOptions {
  requests: number;
  windowSeconds: number;
  clientIp: (c: Context<AppEnv>) => string;
}

const isRateLimiterRes = (value: unknown): value is RateLimiterRes =>
  typeof value === "object" && value !== null && "msBeforeNext" in value;

export function rateLimit({
  requests,
  windowSeconds,
  clientIp,
}: RateLimitOptions): MiddlewareHandler<AppEnv> {
  const limiter = new RateLimiterMemory({
    points: requests,
    duration: windowSeconds,
  });

  return async (c, next) => {
    const key = clientIp(c) || "unknown";

    try {
      const result = await limiter.consume(key);
      c.header("RateLimit-Limit", String(requests));
      c.header("RateLimit-Remaining", String(result.remainingPoints));
      c.header("RateLimit-Reset", String(Math.ceil(result.msBeforeNext / 1000)));
    } catch (rejection) {
      if (!isRateLimiterRes(rejection)) {
        throw rejection;
      }

      const retryAfter = Math.ceil(rejection.msBeforeNext / 1000);
      c.header("Retry-After", String(retryAfter));
      c.header("RateLimit-Limit", String(requests));
      c.header("RateLimit-Remaining", "0");
      return problem(c, {
        title: titleFor(429),
        status: 429,
        detail: `Try again in ${retryAfter}s.`,
      });
    }

    await next();
  };
}
