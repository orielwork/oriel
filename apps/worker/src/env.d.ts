declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    RATE_LIMITER: RateLimit;
    ORIEL_TOKEN?: string;
  }
}
