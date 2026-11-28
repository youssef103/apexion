import { getDb } from "../client";
import { isUniqueViolation } from "../errors";
import { asVarchar } from "../varchar";

/** Metadata only. Encrypted token material is never returned by this layer. */
export type MarketingCredentialMetadata = {
  id: string;
  provider: string;
  kind: string;
  accountLabel: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketingCredentialSave = {
  provider: string;
  kind: string;
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
  accountLabel?: string | null;
};

const metadataFields = [
  "id",
  "provider",
  "kind",
  "accountLabel",
  "createdAt",
  "updatedAt",
] as const;

type MetadataRow = {
  id: string;
  provider: string;
  kind: string;
  accountLabel: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toMetadata(row: MetadataRow): MarketingCredentialMetadata {
  return {
    id: row.id,
    provider: row.provider,
    kind: row.kind,
    accountLabel: row.accountLabel,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/** Upserts on the workspace/provider/kind key without exposing token material. */
export async function saveConnectorCredential(
  workspaceId: string,
  input: MarketingCredentialSave,
): Promise<MarketingCredentialMetadata> {
  const tokens = {
    encryptedTokens: input.encryptedTokens,
    tokenIv: input.tokenIv,
    tokenTag: input.tokenTag,
    accountLabel: input.accountLabel ?? null,
  };
  try {
    const row = await getDb()
      .orm.public.MarketingConnectorCredential.select(...metadataFields)
      .create({
        workspaceId,
        provider: asVarchar<40>(input.provider),
        kind: asVarchar<20>(input.kind),
        ...tokens,
      });
    return toMetadata(row as MetadataRow);
  } catch (error) {
    if (!isUniqueViolation(error, "mkt_u_18")) throw error;
    const row = await getDb()
      .orm.public.MarketingConnectorCredential.select(...metadataFields)
      .where({
        workspaceId,
        provider: asVarchar<40>(input.provider),
        kind: asVarchar<20>(input.kind),
      })
      .update(tokens);
    if (!row) throw new Error("The connector credential vanished during save.");
    return toMetadata(row as MetadataRow);
  }
}

export async function listConnectorCredentials(
  workspaceId: string,
): Promise<MarketingCredentialMetadata[]> {
  const rows = await getDb()
    .orm.public.MarketingConnectorCredential.select(...metadataFields)
    .where({ workspaceId })
    .orderBy((c) => c.provider.asc())
    .all();
  return rows.map((row) => toMetadata(row as MetadataRow));
}

export async function getConnectorCredential(
  workspaceId: string,
  provider: string,
  kind: string,
): Promise<MarketingCredentialMetadata | null> {
  const row = await getDb()
    .orm.public.MarketingConnectorCredential.select(...metadataFields)
    .where({
      workspaceId,
      provider: asVarchar<40>(provider),
      kind: asVarchar<20>(kind),
    })
    .first();
  return row ? toMetadata(row as MetadataRow) : null;
}

/**
 * Internal only — never called from an oRPC handler. Returns the encrypted
 * bundle so the server-side connector can decrypt it with AGENT_CONFIG_SECRET.
 */
export async function getConnectorCredentialTokens(
  workspaceId: string,
  provider: string,
  kind: string,
): Promise<{
  encryptedTokens: string;
  tokenIv: string;
  tokenTag: string;
} | null> {
  const row = await getDb()
    .orm.public.MarketingConnectorCredential.select(
      "encryptedTokens",
      "tokenIv",
      "tokenTag",
    )
    .where({
      workspaceId,
      provider: asVarchar<40>(provider),
      kind: asVarchar<20>(kind),
    })
    .first();
  if (!row) return null;
  return {
    encryptedTokens: row.encryptedTokens,
    tokenIv: row.tokenIv,
    tokenTag: row.tokenTag,
  };
}

export async function deleteConnectorCredential(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingConnectorCredential.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingConnectorCredential.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}
