import { getDb } from "../client";
import { isUniqueViolation } from "../errors";
import { asVarchar } from "../varchar";
import {
  emailFieldMappingsSchema,
  marketingEmailProviderSchema,
  storedEmailFieldMappingsSchema,
  type EmailFieldMapping,
  type MarketingEmailProvider,
} from "@systemcraft/shared";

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

function mappingScope(provider: MarketingEmailProvider, audienceId?: string): string {
  marketingEmailProviderSchema.parse(provider);
  if (provider === "mailchimp" && !audienceId) {
    throw new Error("Mailchimp mappings require an audience.");
  }
  if (audienceId !== undefined && (audienceId.length === 0 || audienceId.length > 255)) {
    throw new Error("Invalid audience ID.");
  }
  return provider === "mailchimp" ? audienceId! : "account";
}

function parseMappings(value: unknown) {
  if (value !== null && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0) {
    return { version: 1 as const, byAudience: {} as Record<string, EmailFieldMapping[]> };
  }
  return storedEmailFieldMappingsSchema.parse(value);
}

export async function getEmailProviderMappings(
  workspaceId: string,
  provider: MarketingEmailProvider,
  audienceId?: string,
): Promise<EmailFieldMapping[]> {
  const scope = mappingScope(provider, audienceId);
  const db = getDb();
  const plan = db.raw.sql`SELECT email_field_mappings FROM marketing_connector_credentials
    WHERE workspace_id = ${workspaceId}::uuid AND provider = ${provider} AND kind = 'email'`
    .returnsRow({ email_field_mappings: "pg/jsonb@1" }).build();
  const [row] = await db.runtime().query(plan);
  return row ? parseMappings(row.email_field_mappings).byAudience[scope] ?? [] : [];
}

export async function saveEmailProviderMappings(
  workspaceId: string,
  provider: MarketingEmailProvider,
  audienceId: string | undefined,
  mappings: EmailFieldMapping[],
): Promise<EmailFieldMapping[]> {
  const scope = mappingScope(provider, audienceId);
  const validated = emailFieldMappingsSchema.parse(mappings);
  const db = getDb();
  return db.transaction(async (tx) => {
    const select = db.raw.sql`SELECT email_field_mappings FROM marketing_connector_credentials
      WHERE workspace_id = ${workspaceId}::uuid AND provider = ${provider} AND kind = 'email' FOR UPDATE`
      .returnsRow({ email_field_mappings: "pg/jsonb@1" }).build();
    const [row] = await tx.query(select);
    if (!row) throw new Error("Email provider is not connected.");
    const stored = parseMappings(row.email_field_mappings);
    const next = { version: 1, byAudience: { ...stored.byAudience, [scope]: validated } };
    storedEmailFieldMappingsSchema.parse(next);
    const update = db.raw.sql`UPDATE marketing_connector_credentials SET email_field_mappings = ${JSON.stringify(next)}::jsonb
      WHERE workspace_id = ${workspaceId}::uuid AND provider = ${provider} AND kind = 'email' RETURNING id`
      .returnsRow({ id: "pg/uuid@1" }).build();
    await tx.query(update);
    return validated;
  });
}
