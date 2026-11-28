import { createHash } from "node:crypto";
import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { asVarchar } from "./varchar";

/** Only the hash is stored. The signed plaintext is returned once at creation. */
export type McpTokenRecord = {
  id: string;
  workspaceId: string;
  name: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

const tokenFields = [
  "id",
  "workspaceId",
  "name",
  "scopes",
  "lastUsedAt",
  "revokedAt",
  "createdAt",
] as const;

type TokenRow = {
  id: string;
  workspaceId: string;
  name: string;
  scopes: readonly string[];
  lastUsedAt: { toString(): string } | null;
  revokedAt: { toString(): string } | null;
  createdAt: { toString(): string };
};

function toRecord(row: TokenRow): McpTokenRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    scopes: [...row.scopes],
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toString() : null,
    createdAt: row.createdAt.toString(),
  };
}

export function hashMcpToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Newest first. A revoked token stays listed so owners can see when it ended. */
export async function listMcpTokens(
  workspaceId: string,
): Promise<McpTokenRecord[]> {
  const rows = await getDb()
    .orm.public.McpToken.select(...tokenFields)
    .where({ workspaceId })
    .orderBy((token) => token.createdAt.desc())
    .all();
  return rows.map((row) => toRecord(row as TokenRow));
}

export async function createMcpToken(
  workspaceId: string,
  input: { name: string; scopes: string[]; tokenHash: string },
): Promise<McpTokenRecord> {
  const row = await getDb()
    .orm.public.McpToken.select(...tokenFields)
    .create({
      workspaceId,
      name: asVarchar<120>(input.name),
      scopes: input.scopes,
      tokenHash: input.tokenHash,
    });
  return toRecord(row as TokenRow);
}

/** Soft revoke keeps the hash unusable without freeing it for reuse. */
export async function revokeMcpToken(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.McpToken.select("id")
    .where({ id, workspaceId, revokedAt: null })
    .update({ revokedAt: Temporal.Now.instant() });
  return row !== null;
}

/**
 * Resolves a token by its globally unique hash and stamps its last use. The
 * hash is workspace-independent, so a token cannot be resolved into another
 * workspace by guessing an id; the route never takes a workspace id from input.
 */
export async function resolveMcpTokenByHash(
  tokenHash: string,
): Promise<McpTokenRecord | null> {
  const row = await getDb()
    .orm.public.McpToken.select(...tokenFields)
    .where({ tokenHash, revokedAt: null })
    .first();
  if (!row) return null;
  await getDb()
    .orm.public.McpToken.select("id")
    .where({ tokenHash })
    .update({ lastUsedAt: Temporal.Now.instant() });
  return toRecord(row as TokenRow);
}
