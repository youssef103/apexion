import { createHash, randomBytes } from "node:crypto";

/** Share tokens are random and stored only as their SHA-256. */
export function newShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function shareUrl(origin: string | undefined, token: string): string {
  const base = (origin ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}/media/shared/${encodeURIComponent(token)}`;
}
