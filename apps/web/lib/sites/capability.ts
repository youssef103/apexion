import "server-only";
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { SiteSubmitTokenInvalidError } from "@systemcraft/shared";
import type { SiteObjectRecord } from "@systemcraft/db";

/**
 * Public submit capability. Only SHA-256 of a random per-object secret is
 * stored; the token is the object id plus an HMAC of that id keyed by the
 * stored hash, so it can be re-issued on read and revoked by rotating the
 * hash. No visitor authenticates and no workspace id comes from the client.
 */
export function newSubmitSecret(): string {
  return createHash("sha256").update(randomBytes(32)).digest("hex");
}

export function issueSubmitToken(objectId: string, storedHash: string): string {
  const signature = createHmac("sha256", storedHash)
    .update(objectId)
    .digest("base64url");
  return `${objectId}.${signature}`;
}

export function verifySubmitToken(
  token: string,
  object: SiteObjectRecord,
): void {
  const split = token.lastIndexOf(".");
  if (split < 1) throw new SiteSubmitTokenInvalidError();
  const objectId = token.slice(0, split);
  if (objectId !== object.id) throw new SiteSubmitTokenInvalidError();
  const expected = issueSubmitToken(object.id, object.submitTokenHash);
  const given = Buffer.from(token);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    throw new SiteSubmitTokenInvalidError();
  }
}
