import "server-only";
import type { AvailableAgentModel } from "@systemcraft/db";
import { OPENAI_BASE_URL } from "@systemcraft/shared";
import {
  catalogReasoningEfforts,
  costString,
  isRecord,
} from "@/lib/agent/catalog-fields";
import { z } from "zod";
import { fetchAgentProvider } from "./provider-fetch";

const openAIAPIKeyCatalogSchema = z.object({ data: z.array(z.unknown()) });
const openAIPlanCatalogSchema = z.object({ models: z.array(z.unknown()) });
const openRouterCatalogSchema = z.object({ data: z.array(z.unknown()) });

export type OpenAIModelCatalogResult = {
  models: AvailableAgentModel[];
  error?: string;
  valid: boolean;
};

export type OpenRouterModelCatalog = {
  modelsById: Map<string, AvailableAgentModel>;
  expiredModelIds: Set<string>;
};

function isExpired(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const expirationTime = Date.parse(value);
  return Number.isFinite(expirationTime) && expirationTime <= Date.now();
}

function openRouterModelFrom(
  value: Record<string, unknown>,
  id: string,
): AvailableAgentModel {
  const pricing = isRecord(value.pricing) ? value.pricing : null;
  const efforts = catalogReasoningEfforts(value);
  const inputCostPerToken = costString(pricing?.prompt);
  const outputCostPerToken = costString(pricing?.completion);
  return {
    id,
    name: (typeof value.name === "string" && value.name) || id,
    reasoningEfforts: efforts,
    inputCostPerToken,
    outputCostPerToken,
    pricingSource:
      inputCostPerToken !== null || outputCostPerToken !== null
        ? "OpenRouter reference"
        : null,
    unavailableReason: null,
  };
}

export async function fetchOpenRouterModelCatalog(): Promise<OpenRouterModelCatalog | null> {
  try {
    const response = await fetch("https://openrouter.ai/api/v1/models", {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return null;
    const parsed = openRouterCatalogSchema.safeParse(await response.json());
    if (!parsed.success) return null;

    const modelsById = new Map<string, AvailableAgentModel>();
    const expiredModelIds = new Set<string>();
    for (const value of parsed.data.data) {
      if (!isRecord(value) || typeof value.id !== "string") continue;
      if (isExpired(value.expiration_date)) {
        expiredModelIds.add(value.id);
        continue;
      }
      modelsById.set(value.id, openRouterModelFrom(value, value.id));
    }
    return { modelsById, expiredModelIds };
  } catch {
    return null;
  }
}

/** Fills missing pricing, names, and effort options from OpenRouter's public catalog. */
export async function enrichOpenAIModels(
  models: readonly AvailableAgentModel[],
  useReferenceName: boolean,
): Promise<AvailableAgentModel[]> {
  const reference = await fetchOpenRouterModelCatalog();
  return models.flatMap((model) => {
    const referenceId = model.id.startsWith("openai/")
      ? model.id
      : `openai/${model.id}`;
    if (reference?.expiredModelIds.has(referenceId)) return [];
    const metadata = reference?.modelsById.get(referenceId);
    if (!metadata) return [model];
    return [
      {
        ...model,
        ...(useReferenceName ? { name: metadata.name } : {}),
        reasoningEfforts: metadata.reasoningEfforts,
        inputCostPerToken: metadata.inputCostPerToken,
        outputCostPerToken: metadata.outputCostPerToken,
        pricingSource: metadata.pricingSource,
      },
    ];
  });
}

export async function fetchOpenAIAPIKeyCatalog(
  baseUrl: string,
  apiKey: string,
): Promise<OpenAIModelCatalogResult> {
  const response = await fetchAgentProvider(`${baseUrl}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    return {
      models: [],
      error: `OpenAI model lookup failed (${response.status}). Check the API key and model access.`,
      valid: false,
    };
  }
  const parsed = openAIAPIKeyCatalogSchema.safeParse(await response.json());
  if (!parsed.success) {
    return {
      models: [],
      error: "OpenAI returned an unsupported model list.",
      valid: false,
    };
  }
  const models = parsed.data.data.flatMap((value) => {
    if (!isRecord(value) || typeof value.id !== "string") return [];
    return [
      {
        id: value.id,
        name:
          (typeof value.display_name === "string" && value.display_name) ||
          (typeof value.name === "string" && value.name) ||
          value.id,
        reasoningEfforts: [],
        inputCostPerToken: null,
        outputCostPerToken: null,
        pricingSource: null,
        unavailableReason: null,
      },
    ];
  });
  const activeModels = await enrichOpenAIModels(models, true);
  return activeModels.length > 0
    ? { models: activeModels, valid: true }
    : {
        models: activeModels,
        error:
          models.length > 0
            ? "OpenAI returned no non-expired models available to this API key."
            : "OpenAI returned no models available to this API key.",
        valid: true,
      };
}

export async function fetchOpenAIChatGPTPlanCatalog(
  accessToken: string,
): Promise<OpenAIModelCatalogResult> {
  const response = await fetch(`${OPENAI_BASE_URL}/models`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    return {
      models: [],
      error: `ChatGPT model lookup failed (${response.status}). Reconnect the account if access was revoked.`,
      valid: false,
    };
  }
  const parsed = openAIPlanCatalogSchema.safeParse(await response.json());
  if (!parsed.success) {
    return {
      models: [],
      error: "OpenAI returned an unsupported ChatGPT model list.",
      valid: false,
    };
  }
  const models = parsed.data.models.flatMap((value) => {
    if (
      !isRecord(value) ||
      value.visibility !== "list" ||
      typeof value.slug !== "string"
    ) {
      return [];
    }
    return [
      {
        id: value.slug,
        name:
          (typeof value.display_name === "string" && value.display_name) ||
          value.slug,
        reasoningEfforts: [],
        inputCostPerToken: null,
        outputCostPerToken: null,
        pricingSource: null,
        unavailableReason: null,
      },
    ];
  });
  const activeModels = await enrichOpenAIModels(models, false);
  return activeModels.length > 0
    ? { models: activeModels, valid: true }
    : {
        models: activeModels,
        error: "No current models are listed for this ChatGPT account.",
        valid: true,
      };
}
