"use client";

import { useTranslations } from "next-intl";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import {
  REASONING_EFFORT_SUGGESTIONS,
  GEMINI_BASE_URL,
  OPENAI_BASE_URL,
  AGENT_MODELS,
  type AgentConfig,
  type AvailableAgentModel,
  type BusinessHours,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";

export type Provider = "neon" | "openai" | "gemini" | "custom";
type Translator = ReturnType<typeof useTranslations>;

type TestResult = { ok: boolean; error?: string; latencyMs?: number };

export function normalizedBaseUrl(
  provider: Provider,
  value: string | null,
): string | null {
  if (provider === "neon") return null;
  const fallback =
    provider === "openai"
      ? OPENAI_BASE_URL
      : provider === "gemini"
        ? GEMINI_BASE_URL
        : "";
  return (value?.trim() || fallback).replace(/\/$/, "") || null;
}

function formatCostPerMillion(costPerToken: string | null): string | null {
  if (costPerToken === null) return null;
  const cost = Number(costPerToken) * 1_000_000;
  if (!Number.isFinite(cost)) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumSignificantDigits: 4,
  }).format(cost);
}

export function costSummary(model: AvailableAgentModel, t: Translator): string {
  const input = formatCostPerMillion(model.inputCostPerToken);
  const output = formatCostPerMillion(model.outputCostPerToken);
  if (!input && !output) return t("config.pricingUnavailable");
  return t("config.costSummary", {
    input: input ?? t("config.notListed"),
    output: output ?? t("config.notListed"),
    source: model.pricingSource ? ` · ${model.pricingSource}` : "",
  });
}

export function catalogTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : `${date.toISOString().replace("T", " ").slice(0, 19)} UTC`;
}

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

type ScheduleDraft = {
  timezone: string;
  rows: Array<{ day: number; enabled: boolean; open: string; close: string }>;
};

function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function defaultScheduleDraft(timezone: string): ScheduleDraft {
  return {
    timezone,
    rows: Array.from({ length: 7 }, (_, day) => ({
      day,
      enabled: day >= 1 && day <= 5,
      open: "09:00",
      close: "17:00",
    })),
  };
}

function scheduleDraftFromSaved(
  saved: BusinessHours | null,
  fallbackTimezone: string,
): ScheduleDraft {
  const draft = defaultScheduleDraft(fallbackTimezone);
  if (!saved) return draft;
  draft.timezone = saved.timezone;
  const present = new Set(saved.intervals.map((interval) => interval.day));
  for (const row of draft.rows) {
    const interval = saved.intervals.find((entry) => entry.day === row.day);
    if (interval) {
      row.enabled = true;
      row.open = interval.open;
      row.close = interval.close;
    } else {
      row.enabled = present.has(row.day);
    }
  }
  return draft;
}

function scheduleFromDraft(draft: ScheduleDraft): BusinessHours | null {
  const intervals = draft.rows
    .filter((row) => row.enabled)
    .map(({ day, open, close }) => ({ day, open, close }));
  if (intervals.length === 0) return null;
  return { timezone: draft.timezone, intervals };
}

/** Rows stay valid while each enabled day ends after it starts. */
function scheduleDraftIsValid(draft: ScheduleDraft): boolean {
  return draft.rows.every((row) => !row.enabled || row.open < row.close);
}

function normalizedSchedule(
  schedule: BusinessHours | null,
): BusinessHours | null {
  if (!schedule) return null;
  return {
    timezone: schedule.timezone,
    intervals: [...schedule.intervals].sort(
      (first, second) =>
        first.day - second.day || first.open.localeCompare(second.open),
    ),
  };
}

function scheduleEquals(
  first: BusinessHours | null,
  second: BusinessHours | null,
): boolean {
  return (
    JSON.stringify(normalizedSchedule(first)) ===
    JSON.stringify(normalizedSchedule(second))
  );
}

export function defaultBaseUrlFor(provider: Provider): string {
  if (provider === "openai") return OPENAI_BASE_URL;
  if (provider === "gemini") return GEMINI_BASE_URL;
  return "";
}

function seededBaseUrl(saved: AgentConfig): string {
  return saved.baseUrl ?? defaultBaseUrlFor(saved.provider);
}

function savedBaseUrlIsLocked(saved: AgentConfig): boolean {
  return (
    saved.provider === "openai" ||
    saved.provider === "gemini" ||
    Boolean(saved.baseUrl)
  );
}

export function apiKeyDescription(
  saved: AgentConfig,
  provider: Provider,
  savedKeyApplies: boolean,
  t: Translator,
): string {
  if (provider === "openai" && saved.openaiConnected) {
    return t("config.chatgptKeyHint");
  }
  if (savedKeyApplies) {
    return t("config.storedKeyHint");
  }
  if (provider === "gemini") {
    return t("config.geminiKeyHint");
  }
  return t("config.keyHint");
}

export function apiKeyPlaceholder(
  _saved: AgentConfig,
  provider: Provider,
  savedKeyApplies: boolean,
): string {
  if (savedKeyApplies) return "••••";
  return provider === "gemini" ? "AIza..." : "sk-...";
}

type AgentConfigSetters = {
  setProvider: Dispatch<SetStateAction<Provider>>;
  setBaseUrl: Dispatch<SetStateAction<string>>;
  setBaseUrlLocked: Dispatch<SetStateAction<boolean>>;
  setApiKeyLocked: Dispatch<SetStateAction<boolean>>;
  setModel: Dispatch<SetStateAction<string>>;
  setReasoningEffort: Dispatch<SetStateAction<string>>;
  setEnabled: Dispatch<SetStateAction<boolean>>;
  setTakeOver: Dispatch<SetStateAction<boolean>>;
  setAutoMode: Dispatch<SetStateAction<boolean>>;
  setScheduleDraft: Dispatch<SetStateAction<ScheduleDraft | null>>;
  setManualModel: Dispatch<SetStateAction<boolean>>;
  setManualEffort: Dispatch<SetStateAction<boolean>>;
};

function useSeedAgentConfigForm(
  saved: AgentConfig | undefined,
  setters: AgentConfigSetters,
): boolean {
  const [seeded, setSeeded] = useState(false);
  if (saved && !seeded) {
    setters.setProvider(saved.provider);
    setters.setBaseUrl(seededBaseUrl(saved));
    setters.setBaseUrlLocked(savedBaseUrlIsLocked(saved));
    setters.setModel(saved.model);
    setters.setReasoningEffort(saved.reasoningEffort);
    setters.setEnabled(saved.enabled);
    setters.setTakeOver(saved.agentEnabled);
    setters.setAutoMode(saved.agentAuto);
    setters.setScheduleDraft(
      scheduleDraftFromSaved(saved.businessHours, browserTimezone()),
    );
    setters.setApiKeyLocked(saved.hasKey);
    setters.setManualModel(saved.provider === "custom");
    setters.setManualEffort(saved.provider === "custom");
    setSeeded(true);
  }
  return seeded;
}

export function useAgentConfigForm(saved: AgentConfig | undefined) {
  const [provider, setProvider] = useState<Provider>("neon");
  const [baseUrl, setBaseUrl] = useState("");
  const [baseUrlLocked, setBaseUrlLocked] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [apiKeyLocked, setApiKeyLocked] = useState(false);
  const [model, setModel] = useState("");
  const [reasoningEffort, setReasoningEffort] = useState<string>("none");
  const [enabled, setEnabled] = useState(false);
  const [manualModel, setManualModel] = useState(false);
  const [manualEffort, setManualEffort] = useState(false);
  const [takeOver, setTakeOver] = useState(true);
  const [autoMode, setAutoMode] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft | null>(
    null,
  );

  // Seed form once when data arrives.
  const seeded = useSeedAgentConfigForm(saved, {
    setProvider,
    setBaseUrl,
    setBaseUrlLocked,
    setApiKeyLocked,
    setModel,
    setReasoningEffort,
    setEnabled,
    setTakeOver,
    setAutoMode,
    setScheduleDraft,
    setManualModel,
    setManualEffort,
  });

  return {
    provider,
    setProvider,
    baseUrl,
    setBaseUrl,
    baseUrlLocked,
    setBaseUrlLocked,
    apiKey,
    setApiKey,
    apiKeyLocked,
    setApiKeyLocked,
    model,
    setModel,
    reasoningEffort,
    setReasoningEffort,
    enabled,
    setEnabled,
    manualModel,
    setManualModel,
    manualEffort,
    setManualEffort,
    takeOver,
    setTakeOver,
    autoMode,
    setAutoMode,
    scheduleDraft,
    setScheduleDraft,
    seeded,
  };
}

export type AgentConfigForm = ReturnType<typeof useAgentConfigForm>;

export function useAgentConfigCatalog({
  provider,
  baseUrl,
  apiKey,
  seeded,
  setManualModel,
  setManualEffort,
}: {
  provider: Provider;
  baseUrl: string;
  apiKey: string;
  seeded: boolean;
  setManualModel: Dispatch<SetStateAction<boolean>>;
  setManualEffort: Dispatch<SetStateAction<boolean>>;
}) {
  const [fetchedModels, setFetchedModels] = useState<
    AvailableAgentModel[] | null
  >(null);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelRecoveryUrl, setModelRecoveryUrl] = useState<string | null>(null);
  const [catalogRefreshedAt, setCatalogRefreshedAt] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!seeded) return;
    const normalized =
      provider === "neon"
        ? null
        : ((
            baseUrl.trim() ||
            (provider === "openai"
              ? OPENAI_BASE_URL
              : provider === "gemini"
                ? GEMINI_BASE_URL
                : null)
          )?.replace(/\/$/, "") ?? null);
    if (provider === "custom" && !normalized) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void client.agentConfig
        .getModels({ provider, baseUrl: normalized })
        .then((catalog) => {
          if (cancelled) return;
          setFetchedModels(catalog.models);
          setCatalogRefreshedAt(catalog.refreshedAt);
          setManualModel(provider === "custom" || catalog.models.length === 0);
          setManualEffort(provider === "custom");
          setModelRecoveryUrl(null);
          setModelsError(null);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setModelsError(
            error instanceof Error
              ? error.message
              : "Couldn't load saved model options.",
          );
          setManualModel(true);
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [baseUrl, provider, seeded, setManualModel, setManualEffort]);

  async function fetchModels() {
    setFetchingModels(true);
    setModelsError(null);
    setModelRecoveryUrl(null);
    try {
      const result = await client.agentConfig.listModels({
        provider,
        baseUrl: baseUrl.trim() || null,
        apiKey: apiKey.trim() || undefined,
      });
      if (result.error) {
        setModelsError(
          result.models.length > 0
            ? `${result.error} Showing the saved model list.`
            : result.error,
        );
        setFetchedModels(result.models);
        setModelRecoveryUrl(result.recoveryUrl ?? null);
        setCatalogRefreshedAt(result.refreshedAt ?? null);
        setManualModel(provider === "custom" || result.models.length === 0);
      } else {
        setFetchedModels(result.models);
        setCatalogRefreshedAt(result.refreshedAt ?? null);
        setManualModel(provider === "custom" || result.models.length === 0);
      }
    } catch (error) {
      setModelsError(error instanceof Error ? error.message : "Fetch failed.");
      setManualModel(provider === "custom" || !fetchedModels?.length);
    } finally {
      setFetchingModels(false);
    }
  }

  return {
    fetchedModels,
    fetchingModels,
    modelsError,
    modelRecoveryUrl,
    catalogRefreshedAt,
    fetchModels,
    setFetchedModels,
    setModelsError,
    setModelRecoveryUrl,
    setCatalogRefreshedAt,
  };
}

export function useAgentConfigMutations({
  queryClient,
  saved,
  form,
  catalog,
}: {
  queryClient: ReturnType<typeof useQueryClient>;
  saved: AgentConfig | undefined;
  form: AgentConfigForm;
  catalog: ReturnType<typeof useAgentConfigCatalog>;
}) {
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [confirmingActivate, setConfirmingActivate] = useState(false);
  const t = useTranslations("agentConfig");

  const updateMutation = useMutation({
    mutationFn: (activate?: boolean) => {
      const draft =
        form.scheduleDraft ??
        scheduleDraftFromSaved(saved?.businessHours ?? null, browserTimezone());
      return client.agentConfig.update({
        provider: form.provider,
        baseUrl: form.baseUrl.trim() || null,
        apiKey: form.apiKey.trim() || undefined,
        model: form.model.trim(),
        reasoningEffort: form.reasoningEffort.trim() || "none",
        enabled: activate ?? form.enabled,
        agentEnabled: form.takeOver,
        agentAuto: form.autoMode,
        businessHours: scheduleFromDraft(draft),
      });
    },
    onSuccess: (result, activate) => {
      queryClient.setQueryData(orpc.agentConfig.get.queryKey(), result);
      form.setApiKey("");
      form.setApiKeyLocked(result.hasKey);
      // "Save and activate" saves enabled=true; the switch must show it.
      form.setEnabled(result.enabled);
      setConfirmingActivate(false);
      setStatus(activate ? t("config.savedAndActive") : t("config.saved"));
    },
    onError: (error) => {
      setConfirmingActivate(false);
      setStatus(
        error instanceof Error ? error.message : t("config.saveFailed"),
      );
    },
  });

  const testMutation = useMutation({
    mutationFn: () =>
      client.agentConfig.testConnection({
        provider: form.provider,
        baseUrl: form.baseUrl.trim() || null,
        apiKey: form.apiKey.trim() || undefined,
        model: form.model.trim(),
        reasoningEffort: form.reasoningEffort.trim() || "none",
        enabled: form.enabled,
      }),
    onSuccess: (result) => setTestResult(result),
    onError: (error) => {
      setTestResult({
        ok: false,
        error: error instanceof Error ? error.message : t("config.testFailed"),
      });
    },
  });

  const disconnectOpenAIMutation = useMutation({
    mutationFn: () => client.agentConfig.disconnectOpenAI(),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({
        queryKey: orpc.agentConfig.get.queryKey(),
      });
      setStatus(
        result.revoked
          ? t("config.disconnectedChatgpt")
          : t("config.disconnectedLocal"),
      );
    },
    onError: (error) => {
      setStatus(
        error instanceof Error ? error.message : t("config.disconnectFailed"),
      );
    },
  });

  const removeMutation = useMutation({
    mutationFn: () => client.agentConfig.remove(),
    onSuccess: (result) => {
      queryClient.setQueryData(orpc.agentConfig.get.queryKey(), {
        provider: "neon",
        baseUrl: null,
        model: AGENT_MODELS.answer.id,
        reasoningEffort: AGENT_MODELS.answer.reasoningEffort,
        enabled: false,
        hasKey: false,
        openaiConnected: false,
        openaiOAuthReady: saved?.openaiOAuthReady ?? false,
        agentEnabled: saved?.agentEnabled ?? true,
        agentAuto: saved?.agentAuto ?? false,
        businessHours: saved?.businessHours ?? null,
      });
      form.setProvider("neon");
      form.setBaseUrl("");
      form.setApiKey("");
      form.setApiKeyLocked(false);
      form.setModel(AGENT_MODELS.answer.id);
      form.setReasoningEffort("none");
      form.setEnabled(false);
      setTestResult(null);
      setConfirmingRemove(false);
      setConfirmingActivate(false);
      catalog.setFetchedModels(null);
      catalog.setModelRecoveryUrl(null);
      catalog.setCatalogRefreshedAt(null);
      form.setManualModel(false);
      form.setManualEffort(false);
      setStatus(
        result.openAIRevoked
          ? t("config.removedConfig")
          : t("config.removedLocal"),
      );
    },
    onError: (error) => {
      setStatus(
        error instanceof Error ? error.message : t("config.removeFailed"),
      );
      setConfirmingRemove(false);
    },
  });

  function clearTestResult() {
    setTestResult(null);
  }

  return {
    testResult,
    status,
    confirmingRemove,
    confirmingActivate,
    setStatus,
    setConfirmingRemove,
    setConfirmingActivate,
    clearTestResult,
    updateMutation,
    testMutation,
    disconnectOpenAIMutation,
    removeMutation,
  };
}

function savedKeyAppliesTo(
  saved: AgentConfig,
  provider: Provider,
  baseUrl: string,
): boolean {
  return (
    saved.provider === provider &&
    saved.hasKey &&
    (provider === "neon" ||
      normalizedBaseUrl(provider, baseUrl) ===
        normalizedBaseUrl(saved.provider, saved.baseUrl))
  );
}

function hasUnsavedChanges({
  saved,
  form,
  currentDraft,
}: {
  saved: AgentConfig;
  form: AgentConfigForm;
  currentDraft: ScheduleDraft;
}): boolean {
  return (
    form.provider !== saved.provider ||
    (form.baseUrl.trim() || null) !== saved.baseUrl ||
    form.model.trim() !== saved.model ||
    (form.reasoningEffort.trim() || "none") !== saved.reasoningEffort ||
    form.enabled !== saved.enabled ||
    Boolean(form.apiKey.trim()) ||
    form.takeOver !== saved.agentEnabled ||
    form.autoMode !== saved.agentAuto ||
    !scheduleEquals(scheduleFromDraft(currentDraft), saved.businessHours)
  );
}

function savedCustomIsActiveFor(saved: AgentConfig): boolean {
  return (
    saved.provider !== "neon" &&
    saved.enabled &&
    Boolean(saved.model.trim()) &&
    ((saved.provider === "openai" && (saved.hasKey || saved.openaiConnected)) ||
      (saved.provider === "gemini" && saved.hasKey) ||
      (saved.provider === "custom" &&
        saved.hasKey &&
        Boolean(saved.baseUrl?.trim())))
  );
}

function activeModelLabelFor(
  saved: AgentConfig,
  savedCustomIsActive: boolean,
  t: Translator,
): string {
  const provider =
    saved.provider === "openai"
      ? saved.openaiConnected
        ? t("config.chatgptPlan")
        : "OpenAI"
      : saved.provider === "gemini"
        ? "Google Gemini"
        : t("config.customEndpoint");
  return savedCustomIsActive
    ? `${provider} · ${saved.model}`
    : `${GATEWAY_NAME} · ${saved.provider === "neon" ? saved.model || AGENT_MODELS.answer.id : AGENT_MODELS.answer.id}`;
}

export const GATEWAY_NAME = "SystemCraft AI Gateway";

export function providerLabels(t: Translator): Record<Provider, string> {
  return {
    neon: t("config.gatewayDefault", { name: GATEWAY_NAME }),
    openai: "OpenAI",
    gemini: "Google Gemini",
    custom: t("config.customEndpointLong"),
  };
}

function canTestProvider({
  provider,
  baseUrl,
  model,
  apiKey,
  savedKeyApplies,
  saved,
}: {
  provider: Provider;
  baseUrl: string;
  model: string;
  apiKey: string;
  savedKeyApplies: boolean;
  saved: AgentConfig;
}): boolean {
  return (
    provider === "neon" ||
    ((provider === "gemini" || Boolean(baseUrl.trim())) &&
      Boolean(model.trim()) &&
      (Boolean(apiKey.trim()) ||
        savedKeyApplies ||
        (provider === "openai" && saved.openaiConnected)))
  );
}

export function deriveAgentConfigState({
  saved,
  form,
  catalog,
  t,
}: {
  saved: AgentConfig;
  form: AgentConfigForm;
  catalog: ReturnType<typeof useAgentConfigCatalog>;
  t: Translator;
}) {
  const custom = form.provider !== "neon";
  const savedKeyApplies = savedKeyAppliesTo(saved, form.provider, form.baseUrl);
  const currentDraft =
    form.scheduleDraft ??
    scheduleDraftFromSaved(saved.businessHours, browserTimezone());
  const scheduleValid = scheduleDraftIsValid(currentDraft);
  const hasChanges = hasUnsavedChanges({ saved, form, currentDraft });
  const savedCustomIsActive = savedCustomIsActiveFor(saved);
  const activeModelLabel = activeModelLabelFor(saved, savedCustomIsActive, t);
  const savedCustomIsIncomplete =
    saved.provider !== "neon" && saved.enabled && !savedCustomIsActive;
  const canTest = canTestProvider({
    provider: form.provider,
    baseUrl: form.baseUrl,
    model: form.model,
    apiKey: form.apiKey,
    savedKeyApplies,
    saved,
  });
  const selectedFetchedModel = catalog.fetchedModels?.find(
    (availableModel) => availableModel.id === form.model,
  );
  const effortSuggestions =
    form.provider === "custom"
      ? []
      : selectedFetchedModel
        ? selectedFetchedModel.reasoningEfforts
        : REASONING_EFFORT_SUGGESTIONS[form.provider];

  return {
    custom,
    savedKeyApplies,
    currentDraft,
    scheduleValid,
    hasChanges,
    savedCustomIsActive,
    activeModelLabel,
    providerLabel: providerLabels(t)[form.provider],
    savedCustomIsIncomplete,
    canTest,
    selectedFetchedModel,
    effortSuggestions,
  };
}
