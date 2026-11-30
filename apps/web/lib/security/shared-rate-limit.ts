import "server-only";
import { consumeRateLimit } from "@systemcraft/db";
import {
  createFixedWindowLimiter,
  type RateLimitResult,
} from "@/lib/sites/rate-limit";

const fallbacks = new Map<
  string,
  ReturnType<typeof createFixedWindowLimiter>
>();

/**
 * Prefers the shared Postgres window. If the migration is not applied yet,
 * falls back to the in-process limiter so public writes still have a cap.
 */
export async function checkSharedLimit(input: {
  key: string;
  limit: number;
  windowMs: number;
}): Promise<RateLimitResult> {
  const shared = await consumeRateLimit(input);
  if (shared !== "unavailable") {
    return {
      allowed: shared.allowed,
      remaining: shared.allowed ? Math.max(0, input.limit - 1) : 0,
      retryAfterMs: shared.retryAfterMs,
    };
  }
  const fallbackKey = `${input.limit}:${input.windowMs}`;
  let fallback = fallbacks.get(fallbackKey);
  if (!fallback) {
    fallback = createFixedWindowLimiter({
      limit: input.limit,
      windowMs: input.windowMs,
    });
    fallbacks.set(fallbackKey, fallback);
  }
  return fallback.check(input.key);
}
