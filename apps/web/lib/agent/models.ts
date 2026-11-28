import "server-only";
import { fetchAgentProvider } from "./provider-fetch";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createNeon } from "@neon/ai-sdk-provider";
import {
  getAgentConfig,
  getAgentModelCatalog,
  type AgentConfigRecord,
} from "@systemcraft/db";
import {
  AGENT_MODELS,
  EMBEDDING_MODEL,
  GEMINI_BASE_URL,
  OPENAI_BASE_URL,
} from "@systemcraft/shared";
import type { EmbeddingModel, LanguageModel } from "ai";
import { decryptSecret } from "@/lib/crypto/secrets";
import { openAIAccessTokenForWorkspace } from "@/lib/openai-oauth";

export type AgentModelSpec = {
  id: string;
  reasoningEffort: string;
  provider?: "neon" | "openai" | "gemini" | "custom";
  baseUrl?: string;
  apiKey?: string;
  authMethod?: "chatgpt_plan";
  reasoningEfforts?: readonly string[];
};

type AgentReasoningOptions =
  | { google: { thinkingConfig: { thinkingLevel: string } } }
  | {
      openai: {
        reasoningEffort: string;
        store?: false;
        systemMessageMode?: "developer";
      };
    }
  | Record<string, never>;

function gatewayEnv(): { baseURL: string; apiKey: string } {
  const baseURL = process.env["NEON_AI_GATEWAY_BASE_URL"];
  const apiKey = process.env["NEON_AI_GATEWAY_TOKEN"];
  if (!baseURL || !apiKey) {
    throw new Error("The Neon AI Gateway isn't configured");
  }
  return { baseURL: baseURL.replace(/\/$/, ""), apiKey };
}

let neonProvider: ReturnType<typeof createNeon> | null = null;
let embeddingProvider: ReturnType<typeof createOpenAI> | null = null;

export function languageModel(spec: AgentModelSpec): LanguageModel {
  if (spec.provider === "gemini") {
    if (!spec.apiKey) throw new Error("A Google AI Studio API key is required");
    return createGoogleGenerativeAI({
      apiKey: spec.apiKey,
      baseURL: spec.baseUrl ?? GEMINI_BASE_URL,
      fetch: fetchAgentProvider,
    })(spec.id);
  }
  if (spec.provider === "openai" && spec.authMethod === "chatgpt_plan") {
    if (!spec.apiKey) throw new Error("A ChatGPT plan connection is required");
    return createOpenAI({
      baseURL: OPENAI_BASE_URL,
      apiKey: spec.apiKey,
      fetch: (input, init) => fetch(input, { ...init, redirect: "error" }),
    }).responses(spec.id);
  }
  if (spec.baseUrl && spec.apiKey) {
    const provider = createOpenAI({
      baseURL: spec.baseUrl.replace(/\/$/, ""),
      apiKey: spec.apiKey,
      fetch: fetchAgentProvider,
    });
    return provider.chat(spec.id);
  }
  if (!neonProvider) {
    neonProvider = createNeon(gatewayEnv());
  }
  return neonProvider(spec.id);
}

/** GPT models ignore the `neon` key; the effort must go under `openai`. */
export function reasoningOptions(spec: AgentModelSpec): AgentReasoningOptions {
  if (spec.provider === "gemini") {
    const knownEfforts = ["minimal", "low", "medium", "high", "xhigh"];
    if (
      spec.reasoningEffort === "none" ||
      !knownEfforts.includes(spec.reasoningEffort) ||
      (spec.reasoningEfforts &&
        !spec.reasoningEfforts.includes(spec.reasoningEffort))
    ) {
      return {};
    }
    return {
      google: {
        thinkingConfig: { thinkingLevel: spec.reasoningEffort },
      },
    };
  }
  if (spec.authMethod === "chatgpt_plan") {
    return {
      openai: {
        reasoningEffort: spec.reasoningEffort,
        store: false,
        systemMessageMode: "developer",
      },
    };
  }
  return { openai: { reasoningEffort: spec.reasoningEffort } };
}

export function embeddingModel(): EmbeddingModel {
  if (!embeddingProvider) {
    const { baseURL, apiKey } = gatewayEnv();
    embeddingProvider = createOpenAI({ baseURL: `${baseURL}/v1`, apiKey });
  }
  return embeddingProvider.embedding(EMBEDDING_MODEL);
}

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
