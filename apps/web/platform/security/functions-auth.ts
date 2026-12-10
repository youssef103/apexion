import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/platform/config/env";

/**
 * True when the request carries `Authorization: Bearer <FUNCTIONS_SECRET>`,
 * the credential the jobs function sends to the /api/internal/* tick routes.
 * Always false when the secret is unset. Compared in constant time.
 */
export function isFunctionsRequest(
  request: Request,
  secret: string | undefined = env.FUNCTIONS_SECRET,
): boolean {
  const header = request.headers.get("authorization") ?? "";
  if (!secret || !header.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
