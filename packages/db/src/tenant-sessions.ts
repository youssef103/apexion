import { createHash } from "node:crypto";
import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";

// ---------------------------------------------------------------------------
// Tenant sessions

export type TenantSessionRecord = {
  tokenHash: string;
  userId: string;
  kind: string;
  workspaceId: string | null;
  agencyId: string | null;
  reason: string | null;
  expiresAt: string | null;
  createdAt: string;
  endedAt: string | null;
};

export type TenantSessionInput = {
  token: string;
  userId: string;
  kind: string;
  workspaceId?: string | null;
  agencyId?: string | null;
  reason?: string | null;
  expiresAt?: string | null;
};

const sessionFields = [
  "tokenHash",
  "userId",
  "kind",
  "workspaceId",
  "agencyId",
  "reason",
  "expiresAt",
  "createdAt",
  "endedAt",
] as const;

type Timestamp = { toString(): string };

type SessionRow = {
  tokenHash: string;
  userId: string;
  kind: string;
  workspaceId: string | null;
  agencyId: string | null;
  reason: string | null;
  expiresAt: Timestamp | null;
  createdAt: Timestamp;
  endedAt: Timestamp | null;
};

function toRecord(row: SessionRow): TenantSessionRecord {
  return {
    tokenHash: row.tokenHash,
    userId: row.userId,
    kind: row.kind,
    workspaceId: row.workspaceId,
    agencyId: row.agencyId,
    reason: row.reason,
    expiresAt: row.expiresAt ? row.expiresAt.toString() : null,
    createdAt: row.createdAt.toString(),
    endedAt: row.endedAt ? row.endedAt.toString() : null,
  };
}

/** Only the digest is ever written; the caller keeps the plaintext token. */
export function hashTenantSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createTenantSession(
  input: TenantSessionInput,
): Promise<{ session: TenantSessionRecord; token: string }> {
  const row = await getDb()
    .orm.public.TenantSession.select(...sessionFields)
    .create({
      tokenHash: hashTenantSessionToken(input.token),
      userId: input.userId,
      kind: input.kind,
      workspaceId: input.workspaceId ?? null,
      agencyId: input.agencyId ?? null,
      reason: input.reason ?? null,
      expiresAt: input.expiresAt
        ? Temporal.Instant.from(input.expiresAt)
        : null,
    });
  return { session: toRecord(row as SessionRow), token: input.token };
}

export async function findTenantSessionByHash(
  tokenHash: string,
): Promise<TenantSessionRecord | null> {
  const row = await getDb()
    .orm.public.TenantSession.select(...sessionFields)
    .where({ tokenHash })
    .first();
  return row ? toRecord(row as SessionRow) : null;
}

/** `null` when the hash is unknown or the session was already ended. */
export async function endTenantSession(
  tokenHash: string,
): Promise<TenantSessionRecord | null> {
  const existing = await findTenantSessionByHash(tokenHash);
  if (!existing || existing.endedAt) return null;
  const row = await getDb()
    .orm.public.TenantSession.select(...sessionFields)
    .where({ tokenHash })
    .update({ endedAt: Temporal.Now.instant() });
  return row ? toRecord(row as SessionRow) : null;
}
