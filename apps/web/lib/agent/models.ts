import "server-only";
import {
  getAgentConfig,
  getAgentModelCatalog,
  getWorkspaceFeatures,
  type AgentConfigRecord,
} from "@systemcraft/db";
import {
  AGENT_MODELS,
  agentProviderFeatures,
  GEMINI_BASE_URL,
  isLocationFeatureEnabled,
  OPENAI_BASE_URL,
} from "@systemcraft/shared";
import { decryptSecret } from "@/lib/crypto/secrets";
import { openAIAccessTokenForWorkspace } from "@/lib/openai-oauth";
import type { AgentModelSpec } from "./model-providers.ts";

export {
  embeddingModel,
  languageModel,
  reasoningOptions,
} from "./model-providers.ts";
export type { AgentModelSpec } from "./model-providers.ts";

type ConfigWithApiKey = AgentConfigRecord & {
  encryptedApiKey: string;
  keyIv: string;
  keyTag: string;
};

type ConfigWithOpenAITokens = AgentConfigRecord & {
  encryptedOpenAITokens: string;
  openAITokenIv: string;
  openAITokenTag: string;
};

function hasApiKey(config: AgentConfigRecord): config is ConfigWithApiKey {
  return Boolean(config.encryptedApiKey && config.keyIv && config.keyTag);
}

function hasOpenAITokens(
  config: AgentConfigRecord,
): config is ConfigWithOpenAITokens {
  return Boolean(
    config.encryptedOpenAITokens &&
    config.openAITokenIv &&
    config.openAITokenTag,
  );
}

async function selectedReasoningEfforts(
  workspaceId: string,
  provider: "gemini" | "openai",
  modelId: string,
  baseUrl: string,
): Promise<Pick<AgentModelSpec, "reasoningEfforts">> {
  const catalog = await getAgentModelCatalog(workspaceId, provider, baseUrl);
  const selected = catalog.models.find(({ id }) => id === modelId);
  return selected ? { reasoningEfforts: selected.reasoningEfforts } : {};
}

async function resolveGeminiSpec(
  workspaceId: string,
  config: AgentConfigRecord,
  fallback: AgentModelSpec,
): Promise<AgentModelSpec> {
  if (!config.enabled || !config.model || !hasApiKey(config)) return fallback;
  const apiKey = decryptSecret(
    config.encryptedApiKey,
    config.keyIv,
    config.keyTag,
  );
  const baseUrl = config.baseUrl || GEMINI_BASE_URL;
  const efforts = await selectedReasoningEfforts(
    workspaceId,
    "gemini",
    config.model,
    baseUrl,
  );
  return {
    provider: "gemini",
    id: config.model,
    reasoningEffort: config.reasoningEffort,
    baseUrl,
    apiKey,
    ...efforts,
  };
}

async function resolveOpenAIPlanSpec(
  workspaceId: string,
  config: AgentConfigRecord,
  fallback: AgentModelSpec,
): Promise<AgentModelSpec> {
  const apiKey = await openAIAccessTokenForWorkspace(workspaceId);
  if (!apiKey) return fallback;
  const efforts = await selectedReasoningEfforts(
    workspaceId,
    "openai",
    config.model,
    OPENAI_BASE_URL,
  );
  return {
    provider: "openai",
    authMethod: "chatgpt_plan",
    id: config.model,
    reasoningEffort: config.reasoningEffort,
    baseUrl: OPENAI_BASE_URL,
    apiKey,
    ...efforts,
  };
}

function resolveKeySpec(config: ConfigWithApiKey): AgentModelSpec {
  const apiKey = decryptSecret(
    config.encryptedApiKey,
    config.keyIv,
    config.keyTag,
  );
  const baseUrl =
    config.baseUrl ||
    (config.provider === "openai" ? OPENAI_BASE_URL : undefined) ||
    undefined;
  return {
    id: config.model,
    reasoningEffort: config.reasoningEffort,
    baseUrl,
    apiKey,
  };
}

/**
 * Resolves the answer model spec for a workspace. A saved Neon model selection
 * always applies; OpenAI-compatible endpoints apply only when enabled.
 * Never throws; falls back to the default on any failure.
 */
export async function resolveAnswerSpec(
  workspaceId: string,
): Promise<AgentModelSpec> {
  const fallback: AgentModelSpec = {
    id: AGENT_MODELS.answer.id,
    reasoningEffort: AGENT_MODELS.answer.reasoningEffort,
  };
  try {
    const config = await getAgentConfig(workspaceId);
    if (!config) return fallback;
    // A provider switched off in Features hands the agent back to the
    // built-in model rather than leaving it without one.
    if (
      config.provider !== "neon" &&
      !isLocationFeatureEnabled(
        await getWorkspaceFeatures(workspaceId),
        agentProviderFeatures[config.provider],
      )
    ) {
      return fallback;
    }
    if (config.provider === "neon") {
      return {
        id: config.model.trim() || fallback.id,
        reasoningEffort:
          config.reasoningEffort.trim() || fallback.reasoningEffort,
      };
    }
    if (config.provider === "gemini") {
      return resolveGeminiSpec(workspaceId, config, fallback);
    }
    if (!config.enabled || !config.model) return fallback;
    if (
      config.provider === "openai" &&
      (config.baseUrl || OPENAI_BASE_URL) === OPENAI_BASE_URL &&
      hasOpenAITokens(config)
    ) {
      return resolveOpenAIPlanSpec(workspaceId, config, fallback);
    }
    if (!hasApiKey(config)) return fallback;
    return resolveKeySpec(config);
  } catch {
    return fallback;
  }
}
