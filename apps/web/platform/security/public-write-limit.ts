import "server-only";
import { createHash } from "node:crypto";
import { SiteRateLimitedError } from "@systemcraft/shared";
import { checkSharedLimit } from "./shared-rate-limit";

export type PublicLimit = { limit: number; windowMs: number };

export const BOOKING_PUBLIC_LIMITS = {
  book: { limit: 10, windowMs: 60_000 },
  read: { limit: 120, windowMs: 60_000 },
  selfService: { limit: 30, windowMs: 60_000 },
} as const satisfies Record<string, PublicLimit>;

function clientKey(headers: Headers, endpoint: string): string {
  const value =
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown";
  return `${endpoint}:${createHash("sha256").update(value).digest("hex")}`;
}

/** Safety limit for unauthenticated writes, per client IP and endpoint. */
export async function enforcePublicWriteLimit(
  headers: Headers,
  endpoint: string,
  { limit, windowMs }: PublicLimit,
): Promise<void> {
  const result = await checkSharedLimit({
    key: clientKey(headers, endpoint),
    limit,
    windowMs,
  });
  if (!result.allowed) {
    throw new SiteRateLimitedError({
      data: {
        retryAfterSeconds: Math.max(1, Math.ceil(result.retryAfterMs / 1000)),
      },
    });
  }
}
