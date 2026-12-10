import "server-only";
import { generateText, streamText } from "ai";
import {
  AGENT_MODELS,
  GEMINI_BASE_URL,
  OPENAI_BASE_URL,
  businessHoursSchema,
  type BusinessHours,
  type ListAgentModelsInput,
  type ListAgentModelsResult,
  type UpdateAgentConfigInput,
} from "@systemcraft/shared";
import {
  deleteAgentConfig,
  getAgentModelCatalog,
  getAgentConfig,
  getAgentContext,
  updateAgentActivation,
  type AgentConfigInput,
  type AgentActivationUpdate,
  type AgentContext,
  type AvailableAgentModel,
  type AgentConfigRecord,
  type AgentProviderValue,
  replaceAgentModelCatalog,
  upsertAgentConfig,
} from "@systemcraft/db";
import {
  agentProviderFeatures,
  WorkspaceRequiredError,
} from "@systemcraft/shared";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secrets";
import { assertFeature, assertLocationFeature } from "@/lib/orpc/feature-guard";
import {
  catalogReasoningEfforts,
  costString,
  isRecord,
  stringArray,
} from "@/lib/agent/catalog-fields";
import {
  languageModel,
  reasoningOptions,
  type AgentModelSpec,
} from "@/lib/agent/models";
import {
  openAIAccessTokenForWorkspace,
  openAIOAuthConfigured,
  revokeOpenAIOAuthConnection,
} from "@/lib/openai-oauth";
import {
  enrichOpenAIModels,
  fetchOpenAIAPIKeyCatalog,
  fetchOpenAIChatGPTPlanCatalog,
  fetchOpenRouterModelCatalog,
} from "@/lib/agent/openai-catalog";
import { ownerProcedure } from "@/lib/orpc/procedures";
import type { AgentConfig as SavedAgentConfig } from "@systemcraft/shared";
import { z } from "zod";
import {
  AgentProviderOriginError,
  fetchAgentProvider,
} from "@/lib/agent/provider-fetch";
import { env } from "@/platform/config/env";

const modelCatalogSchema = z.object({ data: z.array(z.unknown()) });
const geminiCatalogSchema = z.object({
  models: z.array(z.unknown()),
  nextPageToken: z.string().nullable().optional(),
});

type GeminiCatalogPage = {
  models: AvailableAgentModel[];
  nextPageToken: string | null;
  error?: string;
  valid: boolean;
};

type GeminiCatalogResult = {
  models: AvailableAgentModel[];
  error?: string;
  valid: boolean;
};

const GEMINI_MODEL_CHECK_BATCH_SIZE = 8;

async function isGeminiModelAvailable(
  baseUrl: string,
  apiKey: string,
  modelId: string,
): Promise<boolean> {
  try {
    const response = await fetchAgentProvider(
      `${baseUrl}/models/${encodeURIComponent(modelId)}:countTokens`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({ contents: [{ parts: [{ text: "OK" }] }] }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) return false;
    return z
      .object({ totalTokens: z.number() })
      .safeParse(await response.json()).success;
  } catch {
    return false;
  }
}

async function filterAvailableGeminiModels(
  models: readonly AvailableAgentModel[],
  baseUrl: string,
  apiKey: string,
): Promise<AvailableAgentModel[]> {
  const available: AvailableAgentModel[] = [];
  for (
    let index = 0;
    index < models.length;
    index += GEMINI_MODEL_CHECK_BATCH_SIZE
  ) {
    const batch = models.slice(index, index + GEMINI_MODEL_CHECK_BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (model) =>
        (await isGeminiModelAvailable(baseUrl, apiKey, model.id))
          ? model
          : null,
      ),
    );
    available.push(...results.filter((model) => model !== null));
  }
  return available;
}

type ParsedModelCatalog = {
  models: AvailableAgentModel[];
  expiredModelIds: string[];
  error?: string;
  recoveryUrl?: string;
  valid: boolean;
};

function providerBaseUrl(
  provider: AgentProviderValue,
  inputBaseUrl: string | null | undefined,
): string | null {
  const configured = inputBaseUrl?.trim();
  const baseUrl =
    configured ||
    (provider === "openai"
      ? OPENAI_BASE_URL
      : provider === "gemini"
        ? GEMINI_BASE_URL
        : null);
  return baseUrl?.replace(/\/$/, "") ?? null;
}

async function storedProviderApiKey(
  workspaceId: string,
  provider: Exclude<AgentProviderValue, "neon">,
  baseUrl: string,
): Promise<string | undefined> {
  const existing = await getAgentConfig(workspaceId);
  if (!existing || existing.provider !== provider) return undefined;
  if (providerBaseUrl(provider, existing.baseUrl) !== baseUrl) return undefined;
  if (!existing.encryptedApiKey || !existing.keyIv || !existing.keyTag) {
    return undefined;
  }
  return decryptSecret(
    existing.encryptedApiKey,
    existing.keyIv,
    existing.keyTag,
  );
}

function geminiReasoningEfforts(
  modelId: string,
  supportsThinking: boolean,
): string[] {
  if (!supportsThinking) return [];
  const id = modelId.toLowerCase();
  if (id.includes("gemini-4-hydrogen")) {
    return ["low", "medium", "high", "xhigh"];
  }
  if (id.includes("gemini-3.1-pro")) return ["low", "medium", "high"];
  if (id.includes("gemini-3-pro")) return ["low", "high"];
  if (id.includes("gemini-3") && id.includes("flash")) {
    return ["minimal", "low", "medium", "high"];
  }
  return [];
}

function geminiModelsFromResponse(value: unknown): GeminiCatalogPage {
  const parsed = geminiCatalogSchema.safeParse(value);
  if (!parsed.success) {
    return {
      models: [] as AvailableAgentModel[],
      nextPageToken: null,
      error: "Google Gemini returned an unsupported model list.",
      valid: false,
    };
  }

  const models = parsed.data.models.flatMap((value) => {
    if (!isRecord(value) || typeof value.name !== "string") return [];
    const methods = stringArray(value.supportedGenerationMethods);
    if (!methods.includes("generateContent")) return [];
    const id =
      (typeof value.baseModelId === "string" && value.baseModelId) ||
      value.name.replace(/^models\//, "");
    const reasoningEfforts = geminiReasoningEfforts(
      id,
      value.thinking === true,
    );
    return [
      {
        id,
        name:
          (typeof value.displayName === "string" && value.displayName) || id,
        reasoningEfforts,
        inputCostPerToken: null,
        outputCostPerToken: null,
        pricingSource: null,
        unavailableReason: null,
      },
    ];
  });

  return {
    models,
    nextPageToken: parsed.data.nextPageToken ?? null,
    valid: true,
  };
}

function geminiNoModelsError(
  models: readonly AvailableAgentModel[],
  availableModels: readonly AvailableAgentModel[],
): string {
  if (models.length > 0 && availableModels.length > 0) {
    return "Google Gemini models are expired according to OpenRouter's model catalog. Enter a model ID manually if Google still serves it.";
  }
  if (models.length > 0) {
    return "No Google Gemini models passed the availability check. Enter a model ID manually or refresh the catalog later.";
  }
  return "No Gemini models with text generation are available for this key.";
}

async function finalizeGeminiModels(
  models: AvailableAgentModel[],
  baseUrl: string,
  apiKey: string,
): Promise<GeminiCatalogResult> {
  const [availableModels, referenceCatalog] = await Promise.all([
    filterAvailableGeminiModels(models, baseUrl, apiKey),
    fetchOpenRouterModelCatalog(),
  ]);
  const activeModels = availableModels.filter(
    ({ id }) => !referenceCatalog?.expiredModelIds.has(`google/${id}`),
  );
  return activeModels.length > 0
    ? { models: activeModels, valid: true }
    : {
        models: activeModels,
        error: geminiNoModelsError(models, availableModels),
        valid: true,
      };
}

async function fetchGeminiModels(
  baseUrl: string,
  apiKey: string,
): Promise<GeminiCatalogResult> {
  const models: AvailableAgentModel[] = [];
  let pageToken: string | null = null;

  for (let page = 0; page < 5; page += 1) {
    const url = new URL(`${baseUrl}/models`);
    url.searchParams.set("pageSize", "1000");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const response = await fetchAgentProvider(url, {
      headers: { "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      return {
        models: [],
        error: `Google Gemini model lookup failed (${response.status}). Check the API key and Gemini API access.`,
        valid: false,
      };
    }

    const result = geminiModelsFromResponse(await response.json());
    if (!result.valid) return result;
    models.push(...result.models);
    pageToken = result.nextPageToken;
    if (!pageToken) return finalizeGeminiModels(models, baseUrl, apiKey);
  }

  return {
    models,
    error: "Gemini returned more model pages than expected; try again later.",
    valid: true,
  };
}

function safeNeonRecoveryUrl(
  value: string | null | undefined,
): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "console.neon.tech"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

type ParsedCatalogModel = {
  id: string;
  name: string;
  reasoningEfforts: string[];
  inputCostPerToken: string | null;
  outputCostPerToken: string | null;
  pricingSource: string | null;
  enabled: boolean;
  unavailableReason: string | null;
  recoveryUrl: string | null;
  expired: boolean;
};

function parseCatalogModel(
  value: unknown,
  priceSource: string | null,
): ParsedCatalogModel | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const pricing = isRecord(value.pricing) ? value.pricing : null;
  const expirationTime =
    typeof value.expiration_date === "string"
      ? Date.parse(value.expiration_date)
      : Number.NaN;
  return {
    id: value.id,
    name:
      (typeof value.display_name === "string" && value.display_name) ||
      (typeof value.name === "string" && value.name) ||
      value.id,
    reasoningEfforts: catalogReasoningEfforts(value),
    inputCostPerToken: costString(pricing?.prompt),
    outputCostPerToken: costString(pricing?.completion),
    pricingSource:
      pricing?.prompt != null || pricing?.completion != null
        ? priceSource
        : null,
    enabled: value.enabled === true,
    unavailableReason:
      typeof value.unavailable_reason === "string"
        ? value.unavailable_reason
        : null,
    recoveryUrl:
      typeof value.recovery_url === "string" ? value.recovery_url : null,
    expired: Number.isFinite(expirationTime) && expirationTime <= Date.now(),
  };
}

function modelsFromResponse(
  value: unknown,
  provider: "neon" | "openai" | "custom",
  priceSource: string | null,
): ParsedModelCatalog {
  const parsed = modelCatalogSchema.safeParse(value);
  if (!parsed.success) {
    return {
      models: [] as AvailableAgentModel[],
      expiredModelIds: [],
      error: "The endpoint returned an unsupported model list.",
      valid: false,
    };
  }

  const catalogModels = parsed.data.data.flatMap((value) => {
    const model = parseCatalogModel(value, priceSource);
    return model ? [model] : [];
  });
  const expiredModelIds = catalogModels
    .filter((model) => model.expired)
    .map((model) => model.id);
  const models = catalogModels
    .filter(
      (model) =>
        !model.expired &&
        // Disabled gateway models still list; their reason tells the owner
        // why selecting one won't work until the gateway enables them.
        (provider !== "neon" || model.enabled || model.unavailableReason) &&
        (priceSource !== "OpenRouter reference" || !model.expired),
    )
    .map(
      (model) =>
        ({
          id: model.id,
          name: model.name,
          reasoningEfforts: model.reasoningEfforts,
          inputCostPerToken: model.inputCostPerToken,
          outputCostPerToken: model.outputCostPerToken,
          pricingSource: model.pricingSource,
          unavailableReason: model.unavailableReason,
        }) satisfies AvailableAgentModel,
    );

  if (
    provider === "neon" &&
    !models.some((model) => !model.unavailableReason)
  ) {
    const disabledModel = catalogModels.find(
      (model) => !model.enabled && model.unavailableReason,
    );
    return {
      models,
      expiredModelIds,
      error:
        disabledModel?.unavailableReason === "paid_plan_required"
          ? "Models need AI Gateway credits. Add credits in Neon to enable them, or enter a model id manually."
          : "No models are enabled on this gateway. You can still enter a model id manually.",
      recoveryUrl: safeNeonRecoveryUrl(disabledModel?.recoveryUrl),
      valid: true,
    };
  }

  return models.length > 0
    ? { models, expiredModelIds, valid: true }
    : {
        models,
        expiredModelIds,
        error:
          "No models were returned. You can still enter a model id manually.",
        valid: true,
      };
}

/** Invalid or missing stored schedules read as "no business hours set". */
function parseBusinessHours(value: unknown): BusinessHours | null {
  const parsed = businessHoursSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function toSavedAgentConfig(
  record: AgentConfigRecord,
  activation: Pick<
    AgentContext,
    "agentEnabled" | "agentAuto" | "businessHours"
  >,
): SavedAgentConfig {
  return {
    provider: record.provider,
    baseUrl: record.baseUrl,
    model: record.model,
    reasoningEffort: record.reasoningEffort,
    enabled: record.enabled,
    hasKey: Boolean(record.encryptedApiKey),
    agentEnabled: activation.agentEnabled,
    agentAuto: activation.agentAuto,
    businessHours: parseBusinessHours(activation.businessHours),
    openaiConnected: Boolean(
      record.encryptedOpenAITokens &&
      record.openAITokenIv &&
      record.openAITokenTag,
    ),
    openaiOAuthReady: openAIOAuthConfigured(),
  };
}

async function loadSavedAgentConfig(
  workspaceId: string,
): Promise<SavedAgentConfig> {
  const [record, settings] = await Promise.all([
    getAgentConfig(workspaceId),
    getAgentContext(workspaceId),
  ]);
  const activation = {
    agentEnabled: settings?.agentEnabled ?? true,
    agentAuto: settings?.agentAuto ?? false,
    businessHours: settings?.businessHours ?? null,
  };
  if (!record) {
    return {
      provider: "neon",
      baseUrl: null,
      model: AGENT_MODELS.answer.id,
      reasoningEffort: AGENT_MODELS.answer.reasoningEffort,
      enabled: false,
      hasKey: false,
      openaiConnected: false,
      openaiOAuthReady: openAIOAuthConfigured(),
      agentEnabled: activation.agentEnabled,
      agentAuto: activation.agentAuto,
      businessHours: parseBusinessHours(activation.businessHours),
    };
  }
  return toSavedAgentConfig(record, activation);
}

export const get = ownerProcedure.agentConfig.get.handler(({ context }) => {
  assertFeature(context.workspaceFeatures, "agent");
  return loadSavedAgentConfig(context.workspaceId);
});

type StoredCredentials = Pick<
  AgentConfigInput,
  | "encryptedApiKey"
  | "keyIv"
  | "keyTag"
  | "encryptedOpenAITokens"
  | "openAITokenIv"
  | "openAITokenTag"
>;

function keptApiKeyCredential(
  existing: AgentConfigRecord | null,
  mayKeepCredential: boolean,
): Pick<AgentConfigInput, "encryptedApiKey" | "keyIv" | "keyTag"> {
  return {
    encryptedApiKey: mayKeepCredential
      ? (existing?.encryptedApiKey ?? null)
      : null,
    keyIv: mayKeepCredential ? (existing?.keyIv ?? null) : null,
    keyTag: mayKeepCredential ? (existing?.keyTag ?? null) : null,
  };
}

function keptOpenAITokens(
  existing: AgentConfigRecord | null,
  keep: boolean,
): Pick<
  AgentConfigInput,
  "encryptedOpenAITokens" | "openAITokenIv" | "openAITokenTag"
> {
  return {
    encryptedOpenAITokens: keep
      ? (existing?.encryptedOpenAITokens ?? null)
      : null,
    openAITokenIv: keep ? (existing?.openAITokenIv ?? null) : null,
    openAITokenTag: keep ? (existing?.openAITokenTag ?? null) : null,
  };
}

function credentialsForUpdate(
  existing: AgentConfigRecord | null,
  input: UpdateAgentConfigInput,
  baseUrl: string | null,
  apiKey: string | undefined,
): StoredCredentials {
  const mayKeepCredential =
    existing?.provider === input.provider &&
    providerBaseUrl(existing.provider, existing.baseUrl) === baseUrl;
  const keepOpenAITokens =
    !apiKey && existing?.provider === "openai" && input.provider === "openai";
  const keptTokens = keptOpenAITokens(existing, keepOpenAITokens);
  if (!apiKey) {
    return {
      ...keptApiKeyCredential(existing, mayKeepCredential),
      ...keptTokens,
    };
  }
  const encrypted = encryptSecret(apiKey);
  return {
    encryptedApiKey: encrypted.ciphertext,
    keyIv: encrypted.iv,
    keyTag: encrypted.tag,
    ...keptTokens,
  };
}

function activationPatch(
  input: UpdateAgentConfigInput,
): AgentActivationUpdate | null {
  if (
    input.agentEnabled === undefined &&
    input.agentAuto === undefined &&
    input.businessHours === undefined
  ) {
    return null;
  }
  return {
    ...(input.agentEnabled !== undefined
      ? { agentEnabled: input.agentEnabled }
      : {}),
    ...(input.agentAuto !== undefined ? { agentAuto: input.agentAuto } : {}),
    ...(input.businessHours !== undefined
      ? { businessHours: input.businessHours }
      : {}),
  };
}

function activationFromSettings(
  settings: AgentContext | null,
): Pick<AgentContext, "agentEnabled" | "agentAuto" | "businessHours"> {
  return {
    agentEnabled: settings?.agentEnabled ?? true,
    agentAuto: settings?.agentAuto ?? false,
    businessHours: settings?.businessHours ?? null,
  };
}

export const update = ownerProcedure.agentConfig.update.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "agent");
    if (input.provider !== "neon") {
      assertLocationFeature(
        context.workspaceFeatures,
        agentProviderFeatures[input.provider],
      );
    }
    const existing = await getAgentConfig(context.workspaceId);
    const baseUrl = providerBaseUrl(input.provider, input.baseUrl);
    const credentials = credentialsForUpdate(
      existing,
      input,
      baseUrl,
      input.apiKey?.trim(),
    );
    const record = await upsertAgentConfig(context.workspaceId, {
      provider: input.provider,
      baseUrl,
      ...credentials,
      model: input.model,
      reasoningEffort: input.reasoningEffort,
      enabled: input.enabled,
    });
    if (!record) {
      throw new WorkspaceRequiredError();
    }
    const activation = activationPatch(input);
    if (activation) {
      await updateAgentActivation(context.workspaceId, activation);
    }
    const settings = await getAgentContext(context.workspaceId);
    return toSavedAgentConfig(record, activationFromSettings(settings));
  },
);

export const remove = ownerProcedure.agentConfig.remove.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "agent");
    const openAIRevoked = await revokeOpenAIOAuthConnection(
      context.workspaceId,
    );
    await deleteAgentConfig(context.workspaceId);
    return { ok: true, openAIRevoked };
  },
);

export const disconnectOpenAI =
  ownerProcedure.agentConfig.disconnectOpenAI.handler(async ({ context }) => {
    assertFeature(context.workspaceFeatures, "agent");
    const existing = await getAgentConfig(context.workspaceId);
    const apiKey =
      existing?.provider === "openai" &&
      existing.encryptedApiKey &&
      existing.keyIv &&
      existing.keyTag
        ? decryptSecret(
            existing.encryptedApiKey,
            existing.keyIv,
            existing.keyTag,
          )
        : undefined;
    const revoked = await revokeOpenAIOAuthConnection(context.workspaceId);
    if (existing?.provider === "openai") {
      const catalog = apiKey
        ? await fetchOpenAIAPIKeyCatalog(OPENAI_BASE_URL, apiKey)
        : { models: [], valid: true };
      await replaceAgentModelCatalog(
        context.workspaceId,
        "openai",
        OPENAI_BASE_URL,
        catalog.valid ? catalog.models : [],
      );
    }
    return { ok: true, revoked };
  });

type CatalogScope = {
  workspaceId: string;
  input: ListAgentModelsInput;
};

/** Serves the cached catalog for the endpoint a listing attempt reached, if any. */
async function catalogFailure(
  scope: CatalogScope,
  attemptedBaseUrl: string | null,
  error: string,
  recoveryUrl?: string,
): Promise<ListAgentModelsResult> {
  const cached = attemptedBaseUrl
    ? await getAgentModelCatalog(
        scope.workspaceId,
        scope.input.provider,
        attemptedBaseUrl,
      )
    : { models: [], refreshedAt: null };
  return { ...cached, error, ...(recoveryUrl ? { recoveryUrl } : {}) };
}

function withCatalogError(
  cached: ListAgentModelsResult,
  error?: string,
  recoveryUrl?: string,
): ListAgentModelsResult {
  return {
    ...cached,
    ...(error ? { error } : {}),
    ...(recoveryUrl ? { recoveryUrl } : {}),
  };
}

async function listGeminiModels(
  scope: CatalogScope,
): Promise<ListAgentModelsResult> {
  const catalogBaseUrl = providerBaseUrl("gemini", scope.input.baseUrl);
  const fail = (error: string, recoveryUrl?: string) =>
    catalogFailure(scope, catalogBaseUrl, error, recoveryUrl);
  try {
    if (!catalogBaseUrl) {
      return fail("Google Gemini endpoint isn't configured.");
    }
    const apiKey =
      scope.input.apiKey?.trim() ||
      (await storedProviderApiKey(scope.workspaceId, "gemini", catalogBaseUrl));
    if (!apiKey) {
      return fail("Add a Google AI Studio API key to fetch Gemini models.");
    }
    const parsed = await fetchGeminiModels(catalogBaseUrl, apiKey);
    if (!parsed.valid) {
      return fail(parsed.error ?? "Couldn't fetch Gemini models.");
    }
    const cached = await replaceAgentModelCatalog(
      scope.workspaceId,
      "gemini",
      catalogBaseUrl,
      parsed.models,
    );
    return withCatalogError(cached, parsed.error);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

async function listOpenAIModels(
  scope: CatalogScope,
): Promise<ListAgentModelsResult> {
  const catalogBaseUrl = OPENAI_BASE_URL;
  const fail = (error: string, recoveryUrl?: string) =>
    catalogFailure(scope, catalogBaseUrl, error, recoveryUrl);
  try {
    const providedApiKey = scope.input.apiKey?.trim();
    const accessToken = providedApiKey
      ? undefined
      : await openAIAccessTokenForWorkspace(scope.workspaceId);
    const apiKey =
      providedApiKey ||
      (accessToken
        ? undefined
        : await storedProviderApiKey(
            scope.workspaceId,
            "openai",
            catalogBaseUrl,
          ));
    if (!apiKey && !accessToken) {
      return fail(
        "Add an OpenAI API key or connect a ChatGPT account to fetch available models.",
      );
    }
    const parsed = apiKey
      ? await fetchOpenAIAPIKeyCatalog(catalogBaseUrl, apiKey)
      : accessToken
        ? await fetchOpenAIChatGPTPlanCatalog(accessToken)
        : null;
    if (!parsed) return fail("OpenAI credentials are unavailable.");
    if (!parsed.valid) {
      return fail(parsed.error ?? "Couldn't fetch OpenAI models.");
    }
    const cached = await replaceAgentModelCatalog(
      scope.workspaceId,
      "openai",
      catalogBaseUrl,
      parsed.models,
    );
    return withCatalogError(cached, parsed.error);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

type GenericProvider = Exclude<AgentProviderValue, "gemini">;

type EndpointResolution =
  | {
      kind: "endpoint";
      url: string;
      apiKey: string | undefined;
      baseUrl: string;
    }
  | { kind: "failed"; result: ListAgentModelsResult };

async function resolveGenericEndpoint(
  scope: CatalogScope,
): Promise<EndpointResolution> {
  const { workspaceId, input } = scope;
  if (input.provider === "neon") {
    const base = env.NEON_AI_GATEWAY_BASE_URL;
    const token = env.NEON_AI_GATEWAY_TOKEN;
    if (!base || !token) {
      return {
        kind: "failed",
        result: await catalogFailure(
          scope,
          null,
          "SystemCraft AI Gateway isn't configured.",
        ),
      };
    }
    const catalogBaseUrl = base.replace(/\/$/, "");
    return {
      kind: "endpoint",
      url: `${catalogBaseUrl}/v1/models`,
      apiKey: token,
      baseUrl: catalogBaseUrl,
    };
  }
  const baseUrl = providerBaseUrl(input.provider, input.baseUrl);
  if (!baseUrl) {
    return {
      kind: "failed",
      result: await catalogFailure(scope, null, "Base URL is required."),
    };
  }
  let apiKey: string | undefined;
  try {
    apiKey =
      input.apiKey?.trim() ||
      (await storedProviderApiKey(workspaceId, input.provider, baseUrl));
  } catch (error) {
    return {
      kind: "failed",
      result: await catalogFailure(
        scope,
        baseUrl,
        error instanceof Error ? error.message : String(error),
      ),
    };
  }
  const url = baseUrl.endsWith("/v1")
    ? `${baseUrl}/models`
    : `${baseUrl}/v1/models`;
  return { kind: "endpoint", url, apiKey, baseUrl };
}

function priceSourceFor(provider: AgentProviderValue): string {
  return provider === "neon"
    ? "Neon AI Gateway"
    : provider === "openai"
      ? "OpenAI-compatible endpoint"
      : "Custom endpoint";
}

async function tryCustomAltUrl(
  scope: CatalogScope,
  url: string,
  apiKey: string | undefined,
  baseUrl: string,
  provider: GenericProvider,
): Promise<ListAgentModelsResult | null> {
  if (provider !== "custom") return null;
  const altUrl = `${baseUrl}/models`;
  if (altUrl === url) return null;
  const alt = await fetchAgentProvider(altUrl, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    signal: AbortSignal.timeout(15000),
  });
  if (!alt.ok) return null;
  const parsed = modelsFromResponse(
    await alt.json(),
    provider,
    "Custom endpoint",
  );
  if (!parsed.valid) {
    return catalogFailure(
      scope,
      baseUrl,
      parsed.error ?? "Invalid model catalog.",
    );
  }
  const cached = await replaceAgentModelCatalog(
    scope.workspaceId,
    provider,
    baseUrl,
    parsed.models,
  );
  return withCatalogError(cached, parsed.error);
}

async function parseAndSaveCatalog(
  scope: CatalogScope,
  body: unknown,
  baseUrl: string,
  provider: GenericProvider,
): Promise<ListAgentModelsResult> {
  try {
    const parsed = modelsFromResponse(body, provider, priceSourceFor(provider));
    if (!parsed.valid) {
      return catalogFailure(
        scope,
        baseUrl,
        parsed.error ?? "Invalid model catalog.",
      );
    }
    const models =
      provider === "neon"
        ? await enrichOpenAIModels(parsed.models, true)
        : parsed.models;
    const cached = await replaceAgentModelCatalog(
      scope.workspaceId,
      provider,
      baseUrl,
      models,
    );
    return withCatalogError(cached, parsed.error, parsed.recoveryUrl);
  } catch (error) {
    return catalogFailure(
      scope,
      baseUrl,
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function fetchGenericCatalog(
  scope: CatalogScope,
  url: string,
  apiKey: string | undefined,
  baseUrl: string,
  provider: GenericProvider,
): Promise<ListAgentModelsResult> {
  let body: unknown;
  try {
    const request = provider === "neon" ? fetch : fetchAgentProvider;
    const response = await request(url, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const alt = await tryCustomAltUrl(scope, url, apiKey, baseUrl, provider);
      return (
        alt ??
        (await catalogFailure(
          scope,
          baseUrl,
          `Request failed (${response.status}).`,
        ))
      );
    }
    body = await response.json();
  } catch (error) {
    return catalogFailure(
      scope,
      baseUrl,
      error instanceof Error ? error.message : String(error),
    );
  }
  return parseAndSaveCatalog(scope, body, baseUrl, provider);
}

async function listGenericModels(
  scope: CatalogScope,
  provider: GenericProvider,
): Promise<ListAgentModelsResult> {
  const resolved = await resolveGenericEndpoint(scope);
  if (resolved.kind === "failed") return resolved.result;
  const { url, apiKey, baseUrl } = resolved;
  return fetchGenericCatalog(scope, url, apiKey, baseUrl, provider);
}

export const listModels = ownerProcedure.agentConfig.listModels.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "agent");
    const scope: CatalogScope = {
      workspaceId: context.workspaceId,
      input,
    };
    try {
      if (input.provider === "gemini") return listGeminiModels(scope);
      if (
        input.provider === "openai" &&
        providerBaseUrl("openai", input.baseUrl) === OPENAI_BASE_URL
      ) {
        return listOpenAIModels(scope);
      }
      return listGenericModels(scope, input.provider);
    } catch (error) {
      return catalogFailure(
        scope,
        null,
        error instanceof Error ? error.message : String(error),
      );
    }
  },
);

export const getModels = ownerProcedure.agentConfig.getModels.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "agent");
    let baseUrl: string | null;
    if (input.provider === "neon") {
      baseUrl = env.NEON_AI_GATEWAY_BASE_URL?.replace(/\/$/, "") ?? null;
    } else {
      baseUrl = providerBaseUrl(input.provider, input.baseUrl);
    }
    if (!baseUrl) return { models: [], refreshedAt: null };
    return getAgentModelCatalog(context.workspaceId, input.provider, baseUrl);
  },
);

function connectionApiKeyError(provider: AgentProviderValue): string {
  return provider === "gemini"
    ? "A Google AI Studio API key is required."
    : "An API key is required.";
}

function connectionFailureMessage(
  provider: AgentProviderValue,
  error: unknown,
): string {
  if (error instanceof AgentProviderOriginError) return error.message;
  return provider === "openai"
    ? "OpenAI connection failed. Check the credentials and selected model."
    : error instanceof Error
      ? error.message
      : String(error);
}

async function runConnectionTest(spec: AgentModelSpec): Promise<void> {
  if (spec.authMethod === "chatgpt_plan") {
    await streamText({
      model: languageModel(spec),
      prompt: "Reply with OK",
      abortSignal: AbortSignal.timeout(15000),
      providerOptions: reasoningOptions(spec),
      maxRetries: 0,
    }).text;
  } else {
    await generateText({
      model: languageModel(spec),
      prompt: "Reply with OK",
      maxOutputTokens: 5,
      abortSignal: AbortSignal.timeout(15000),
      providerOptions: reasoningOptions(spec),
    });
  }
}

export const testConnection = ownerProcedure.agentConfig.testConnection.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "agent");
    const start = performance.now();
    try {
      if (input.provider === "neon") {
        await generateText({
          model: languageModel(AGENT_MODELS.answer),
          prompt: "Reply with OK",
          maxOutputTokens: 5,
          abortSignal: AbortSignal.timeout(15000),
        });
        return { ok: true, latencyMs: Math.round(performance.now() - start) };
      }

      const baseUrl = providerBaseUrl(input.provider, input.baseUrl);
      const modelId = input.model?.trim();
      if (!baseUrl || !modelId) {
        return { ok: false, error: "Base URL and model are required." };
      }

      let authMethod: "chatgpt_plan" | undefined;
      let apiKey = input.apiKey?.trim();
      if (
        !apiKey &&
        input.provider === "openai" &&
        baseUrl === OPENAI_BASE_URL
      ) {
        apiKey = await openAIAccessTokenForWorkspace(context.workspaceId);
        if (apiKey) authMethod = "chatgpt_plan";
      }
      if (!apiKey) {
        apiKey = await storedProviderApiKey(
          context.workspaceId,
          input.provider,
          baseUrl,
        );
      }
      if (!apiKey) {
        return { ok: false, error: connectionApiKeyError(input.provider) };
      }

      const catalog = await getAgentModelCatalog(
        context.workspaceId,
        input.provider,
        baseUrl,
      );
      const availableModel = catalog.models.find(({ id }) => id === modelId);
      const spec: AgentModelSpec = {
        id: modelId,
        provider: input.provider,
        baseUrl,
        apiKey,
        ...(authMethod ? { authMethod } : {}),
        reasoningEffort: input.reasoningEffort,
        ...(availableModel
          ? { reasoningEfforts: availableModel.reasoningEfforts }
          : {}),
      };
      await runConnectionTest(spec);
      return { ok: true, latencyMs: Math.round(performance.now() - start) };
    } catch (error) {
      return {
        ok: false,
        error: connectionFailureMessage(input.provider, error),
        latencyMs: Math.round(performance.now() - start),
      };
    }
  },
);
