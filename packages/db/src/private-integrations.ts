import { createHash, randomBytes } from "node:crypto";
import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { asVarchar, asVarcharOrNull } from "./varchar";

/** Only the hash is stored; the plaintext is returned once and never persisted. */
export type PrivateIntegrationRecord = {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  scopes: string[];
  expiresAt: string | null;
  tokenPreview: string;
  createdByName: string;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const integrationFields = [
  "id",
  "workspaceId",
  "name",
  "description",
  "scopes",
  "expiresAt",
  "tokenPreview",
  "createdByName",
  "lastUsedAt",
  "createdAt",
  "updatedAt",
] as const;

type IntegrationRow = {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  scopes: readonly string[];
  expiresAt: { toString(): string } | null;
  tokenPreview: string | null;
  createdByName: string;
  lastUsedAt: { toString(): string } | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toRecord(row: IntegrationRow): PrivateIntegrationRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description,
    scopes: [...row.scopes],
    expiresAt: row.expiresAt ? row.expiresAt.toString() : null,
    tokenPreview: row.tokenPreview ?? "",
    createdByName: row.createdByName,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toString() : null,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

export function hashPrivateIntegrationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generatePrivateIntegrationToken(): string {
  return `scpi_${randomBytes(32).toString("base64url")}`;
}

/** Newest first. No token material is read from the table. */
export async function listPrivateIntegrations(
  workspaceId: string,
): Promise<PrivateIntegrationRecord[]> {
  const rows = await getDb()
    .orm.public.PrivateIntegration.select(...integrationFields)
    .where({ workspaceId })
    .orderBy((integration) => integration.createdAt.desc())
    .all();
  return rows.map((row) => toRecord(row as IntegrationRow));
}

export async function createPrivateIntegration(
  workspaceId: string,
  input: {
    name: string;
    description: string | null;
    scopes: string[];
    expiresAt: string | null;
    createdByName: string;
  },
): Promise<{ integration: PrivateIntegrationRecord; token: string }> {
  const token = generatePrivateIntegrationToken();
  const row = await getDb()
    .orm.public.PrivateIntegration.select(...integrationFields)
    .create({
      workspaceId,
      name: asVarchar<120>(input.name),
      description: asVarcharOrNull<500>(input.description),
      tokenHash: hashPrivateIntegrationToken(token),
      tokenPreview: `${token.slice(0, 10)}…${token.slice(-4)}`,
      scopes: input.scopes,
      expiresAt: input.expiresAt
        ? Temporal.Instant.from(input.expiresAt)
        : null,
      createdByName: asVarchar<200>(input.createdByName),
    });
  return { integration: toRecord(row as IntegrationRow), token };
}

/** `false` when the id doesn't belong to this workspace. */
export async function revokePrivateIntegration(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.PrivateIntegration.select("id")
    .where({ id, workspaceId })
    .delete();
  return row !== null;
}

/**
 * Resolves a bearer token to its workspace and records the use. The hash is
 * globally unique, so a token from another workspace can never resolve here;
 * there is no plaintext token to compare against a tenant-scoped column.
 */
export async function verifyPrivateIntegrationToken(token: string): Promise<{
  workspaceId: string;
  integrationId: string;
  scopes: string[];
} | null> {
  const tokenHash = hashPrivateIntegrationToken(token);
  const row = await getDb()
    .orm.public.PrivateIntegration.select(
      "id",
      "workspaceId",
      "scopes",
      "expiresAt",
    )
    .where({ tokenHash })
    .first();
  if (!row) return null;
  if (row.expiresAt) {
    const expiresAt = Temporal.Instant.from(row.expiresAt.toString());
    if (
      Temporal.Now.instant().epochMilliseconds >= expiresAt.epochMilliseconds
    ) {
      return null;
    }
  }
  const updated = await getDb()
    .orm.public.PrivateIntegration.select("id")
    .where({ tokenHash })
    .update({ lastUsedAt: Temporal.Now.instant() });
  if (!updated) return null;
  return {
    workspaceId: row.workspaceId,
    integrationId: row.id,
    scopes: [...row.scopes],
  };
}
