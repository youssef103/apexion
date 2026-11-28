import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

export type AgentProviderValue = "neon" | "openai" | "gemini" | "custom";
export type ReasoningEffortValue = string;

export type AgentConfigRecord = {
  id: string;
  workspaceId: string;
  provider: AgentProviderValue;
  baseUrl: string | null;
  encryptedApiKey: string | null;
  keyIv: string | null;
  keyTag: string | null;
  encryptedOpenAITokens: string | null;
  openAITokenIv: string | null;
  openAITokenTag: string | null;
  model: string;
  reasoningEffort: ReasoningEffortValue;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AgentConfigInput = {
  provider: AgentProviderValue;
  baseUrl: string | null;
  encryptedApiKey: string | null;
  keyIv: string | null;
  keyTag: string | null;
  encryptedOpenAITokens: string | null;
  openAITokenIv: string | null;
  openAITokenTag: string | null;
  model: string;
  reasoningEffort: ReasoningEffortValue;
  enabled: boolean;
};

const configFields = [
  "id",
  "workspaceId",
  "provider",
  "baseUrl",
  "encryptedApiKey",
  "keyIv",
  "keyTag",
  "encryptedOpenAITokens",
  "openAITokenIv",
  "openAITokenTag",
  "model",
  "reasoningEffort",
  "enabled",
  "createdAt",
  "updatedAt",
] as const;

type ConfigRow = {
  id: string;
  workspaceId: string;
  provider: AgentProviderValue;
  baseUrl: string | null;
  encryptedApiKey: string | null;
  keyIv: string | null;
  keyTag: string | null;
  encryptedOpenAITokens: string | null;
  openAITokenIv: string | null;
  openAITokenTag: string | null;
  model: string;
  reasoningEffort: ReasoningEffortValue;
  enabled: boolean;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toRecord(row: ConfigRow): AgentConfigRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    provider: row.provider,
    baseUrl: row.baseUrl,
    encryptedApiKey: row.encryptedApiKey,
    keyIv: row.keyIv,
    keyTag: row.keyTag,
    encryptedOpenAITokens: row.encryptedOpenAITokens,
    openAITokenIv: row.openAITokenIv,
    openAITokenTag: row.openAITokenTag,
    model: row.model,
    reasoningEffort: row.reasoningEffort,
    enabled: row.enabled,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

export async function getAgentConfig(
  workspaceId: string,
): Promise<AgentConfigRecord | null> {
  const row = await getDb()
    .orm.public.AgentConfig.select(...configFields)
    .where({ workspaceId })
    .first();
  return row ? toRecord(row as ConfigRow) : null;
}

export async function upsertAgentConfig(
  workspaceId: string,
  input: AgentConfigInput,
): Promise<AgentConfigRecord | null> {
  const existing = await getAgentConfig(workspaceId);
  const payload = {
    provider: input.provider,
    baseUrl: input.baseUrl,
    encryptedApiKey: input.encryptedApiKey,
    keyIv: input.keyIv,
    keyTag: input.keyTag,
    encryptedOpenAITokens: input.encryptedOpenAITokens,
    openAITokenIv: input.openAITokenIv,
    openAITokenTag: input.openAITokenTag,
    model: input.model,
    reasoningEffort: input.reasoningEffort,
    enabled: input.enabled,
  };
  if (existing) {
    const row = await getDb()
      .orm.public.AgentConfig.select(...configFields)
      .where({ workspaceId })
      .update(payload);
    return row ? toRecord(row as ConfigRow) : null;
  }
  try {
    const row = await getDb()
      .orm.public.AgentConfig.select(...configFields)
      .create({ workspaceId, ...payload });
    return toRecord(row as ConfigRow);
  } catch (error) {
    if (!isUniqueViolation(error, "agent_configs_workspace_id_key"))
      throw error;
    const row = await getDb()
      .orm.public.AgentConfig.select(...configFields)
      .where({ workspaceId })
      .update(payload);
    return row ? toRecord(row as ConfigRow) : null;
  }
}

export async function deleteAgentConfig(workspaceId: string): Promise<void> {
  await getDb()
    .orm.public.AgentConfig.select("id")
    .where({ workspaceId })
    .delete();
}

export async function replaceOpenAITokensIfCurrent(
  workspaceId: string,
  expectedCiphertext: string,
  tokens: Pick<
    AgentConfigInput,
    "encryptedOpenAITokens" | "openAITokenIv" | "openAITokenTag"
  >,
): Promise<AgentConfigRecord | null> {
  const row = await getDb()
    .orm.public.AgentConfig.select(...configFields)
    .where({ workspaceId, encryptedOpenAITokens: expectedCiphertext })
    .update(tokens);
  return row ? toRecord(row as ConfigRow) : null;
}

export async function clearOpenAITokens(
  workspaceId: string,
): Promise<AgentConfigRecord | null> {
  const row = await getDb()
    .orm.public.AgentConfig.select(...configFields)
    .where({ workspaceId })
    .update({
      encryptedOpenAITokens: null,
      openAITokenIv: null,
      openAITokenTag: null,
    });
  return row ? toRecord(row as ConfigRow) : null;
}
