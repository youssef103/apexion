import { getDb } from "./client";

export type RateLimitDecision = {
  allowed: boolean;
  retryAfterMs: number;
};

/**
 * Shared fixed window. The key is opaque and capped at the column width.
 * A missing table is reported as `unavailable` so callers can fall back
 * until the migration is applied.
 */
export async function consumeRateLimit(input: {
  key: string;
  limit: number;
  windowMs: number;
}): Promise<RateLimitDecision | "unavailable"> {
  const key = input.key.slice(0, 200);
  const plan = getDb().raw.sql`
    INSERT INTO rate_limit_buckets (key, count, window_start)
    VALUES (${key}, 1, clock_timestamp())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE
        WHEN EXTRACT(EPOCH FROM (clock_timestamp() - rate_limit_buckets.window_start)) * 1000
          >= ${input.windowMs}
        THEN 1
        ELSE rate_limit_buckets.count + 1
      END,
      window_start = CASE
        WHEN EXTRACT(EPOCH FROM (clock_timestamp() - rate_limit_buckets.window_start)) * 1000
          >= ${input.windowMs}
        THEN clock_timestamp()
        ELSE rate_limit_buckets.window_start
      END
    RETURNING count,
      GREATEST(
        0,
        ${input.windowMs} - (
          EXTRACT(EPOCH FROM (clock_timestamp() - window_start)) * 1000
        )
      )::int AS retry_after_ms`
    .returnsRow({ count: "pg/int4@1", retry_after_ms: "pg/int4@1" })
    .build();
  try {
    const [row] = await getDb().runtime().query(plan);
    const count = row?.count ?? 1;
    const allowed = count <= input.limit;
    return {
      allowed,
      retryAfterMs: allowed ? 0 : (row?.retry_after_ms ?? input.windowMs),
    };
  } catch (error) {
    if (isMissingRelation(error)) return "unavailable";
    throw error;
  }
}

function isMissingRelation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? error.code : undefined;
  if (code === "42P01") return true;
  const message = error instanceof Error ? error.message : "";
  return /rate_limit_buckets/i.test(message) && /does not exist/i.test(message);
}
