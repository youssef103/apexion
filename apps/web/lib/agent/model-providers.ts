import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createNeon } from "@neon/ai-sdk-provider";
import {
  EMBEDDING_MODEL,
  GEMINI_BASE_URL,
  OPENAI_BASE_URL,
} from "@systemcraft/shared";
import type { EmbeddingModel, LanguageModel } from "ai";
import { fetchAgentProvider } from "./provider-fetch.ts";
import { env } from "@/platform/config/env";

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

type ModelProviderAdapter = {
  matches: (spec: AgentModelSpec) => boolean;
  create: (spec: AgentModelSpec) => LanguageModel;
};

function gatewayEnv(): { baseURL: string; apiKey: string } {
  const baseURL = env.NEON_AI_GATEWAY_BASE_URL;
  const apiKey = env.NEON_AI_GATEWAY_TOKEN;
  if (!baseURL || !apiKey) {
    throw new Error("The Neon AI Gateway isn't configured");
  }
  return { baseURL: baseURL.replace(/\/$/, ""), apiKey };
}

let neonProvider: ReturnType<typeof createNeon> | null = null;
let embeddingProvider: ReturnType<typeof createOpenAI> | null = null;

const modelProviderAdapters: readonly ModelProviderAdapter[] = [
  {
    matches: (spec) => spec.provider === "gemini",
    create: (spec) => {
      if (!spec.apiKey)
        throw new Error("A Google AI Studio API key is required");
      return createGoogleGenerativeAI({
        apiKey: spec.apiKey,
        baseURL: spec.baseUrl ?? GEMINI_BASE_URL,
        fetch: fetchAgentProvider,
      })(spec.id);
    },
  },
  {
    matches: (spec) =>
      spec.provider === "openai" && spec.authMethod === "chatgpt_plan",
    create: (spec) => {
      if (!spec.apiKey)
        throw new Error("A ChatGPT plan connection is required");
      return createOpenAI({
        baseURL: OPENAI_BASE_URL,
        apiKey: spec.apiKey,
        fetch: (input, init) => fetch(input, { ...init, redirect: "error" }),
      }).responses(spec.id);
    },
  },
  {
    matches: (spec) => Boolean(spec.baseUrl && spec.apiKey),
    create: (spec) => {
      const provider = createOpenAI({
        baseURL: spec.baseUrl!.replace(/\/$/, ""),
        apiKey: spec.apiKey!,
        fetch: fetchAgentProvider,
      });
      return provider.chat(spec.id);
    },
  },
  {
    matches: () => true,
    create: (spec) => {
      if (!neonProvider) neonProvider = createNeon(gatewayEnv());
      return neonProvider(spec.id);
    },
  },
];

function modelProviderFor(spec: AgentModelSpec): ModelProviderAdapter {
  const provider = modelProviderAdapters.find((adapter) =>
    adapter.matches(spec),
  );
  if (!provider)
    throw new Error(`No model provider for ${spec.provider ?? "neon"}.`);
  return provider;
}

export function languageModel(spec: AgentModelSpec): LanguageModel {
  return modelProviderFor(spec).create(spec);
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
