"use client";

import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, CheckIcon, TriangleAlertIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { Button } from "@systemcraft/design-system/components";
import { Input } from "@systemcraft/design-system/components";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@systemcraft/design-system/components";
import { Switch } from "@systemcraft/design-system/components";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/ui/tabs";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
} from "@systemcraft/design-system/ui/combobox";
import {
  REASONING_EFFORT_SUGGESTIONS,
  GEMINI_BASE_URL,
  OPENAI_BASE_URL,
  AGENT_MODELS,
  type AgentConfig,
  type AvailableAgentModel,
  type BusinessHours,
} from "@systemcraft/shared";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { VoiceAiSection } from "./voice-ai-section";
import { AgentTemplateSection } from "./agent-template-section";
import { AgentConfigSkeleton } from "./agent-config-skeleton";
import { LoadError } from "@/components/loading/load-error";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

type Provider = "neon" | "openai" | "gemini" | "custom";
type Translator = ReturnType<typeof useTranslations>;

type TestResult = { ok: boolean; error?: string; latencyMs?: number };

function normalizedBaseUrl(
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

function costSummary(model: AvailableAgentModel, t: Translator): string {
  const input = formatCostPerMillion(model.inputCostPerToken);
  const output = formatCostPerMillion(model.outputCostPerToken);
  if (!input && !output) return t("config.pricingUnavailable");
  return t("config.costSummary", {
    input: input ?? t("config.notListed"),
    output: output ?? t("config.notListed"),
    source: model.pricingSource ? ` · ${model.pricingSource}` : "",
  });
}

function catalogTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : `${date.toISOString().replace("T", " ").slice(0, 19)} UTC`;
}

const WEEKDAYS = [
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

function defaultBaseUrlFor(provider: Provider): string {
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

function apiKeyDescription(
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

function apiKeyPlaceholder(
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

function useAgentConfigForm(saved: AgentConfig | undefined) {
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

type AgentConfigForm = ReturnType<typeof useAgentConfigForm>;

function useAgentConfigCatalog({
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

function useAgentConfigMutations({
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

const GATEWAY_NAME = "SystemCraft AI Gateway";

function providerLabels(t: Translator): Record<Provider, string> {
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

function deriveAgentConfigState({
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

type ConfigState = {
  saved: AgentConfig;
  form: AgentConfigForm;
  catalog: ReturnType<typeof useAgentConfigCatalog>;
  mutations: ReturnType<typeof useAgentConfigMutations>;
  derived: ReturnType<typeof deriveAgentConfigState>;
};

type ConfigViewProps = { config: ConfigState };

function AgentTakeOverSection({ config }: ConfigViewProps) {
  const { form, derived } = config;
  const t = useTranslations("agentConfig");
  const { currentDraft } = derived;
  return (
    <SettingsSection
      id="agent-take-over"
      title={t("takeover.title")}
      description={t("takeover.description")}
    >
      <SettingsRow
        label={t("takeover.label")}
        htmlFor="agentTakeOver"
        description={t("takeover.descriptionLong")}
      >
        <Switch
          id="agentTakeOver"
          checked={form.takeOver}
          onCheckedChange={form.setTakeOver}
        />
      </SettingsRow>
      <SettingsRow
        label={t("takeover.autoLabel")}
        htmlFor="agentAuto"
        description={
          form.takeOver
            ? t("takeover.autoDisabledHint")
            : t("takeover.autoHint")
        }
      >
        <Switch
          id="agentAuto"
          checked={form.autoMode}
          onCheckedChange={form.setAutoMode}
          disabled={form.takeOver}
        />
      </SettingsRow>
      {!form.takeOver && form.autoMode && (
        <SettingsRow
          label={t("takeover.businessHours")}
          description={t("takeover.businessHoursHint")}
        >
          <div className="flex flex-col gap-2 rounded-xl bg-muted/30 p-3 ring-1 ring-foreground/5">
            {currentDraft.rows.map((row) => (
              <div
                key={row.day}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-2 py-1 transition-colors duration-150 ease-out hover:bg-background/70"
              >
                <Switch
                  id={`scheduleDay${row.day}`}
                  checked={row.enabled}
                  onCheckedChange={(checked) =>
                    form.setScheduleDraft({
                      ...currentDraft,
                      rows: currentDraft.rows.map((entry) =>
                        entry.day === row.day
                          ? { ...entry, enabled: checked }
                          : entry,
                      ),
                    })
                  }
                  aria-label={t("takeover.dayEnabled", {
                    day: t(`weekdays.${WEEKDAYS[row.day].toLowerCase()}`),
                  })}
                />
                <label
                  htmlFor={`scheduleDay${row.day}`}
                  className="w-24 text-sm text-muted-foreground"
                >
                  {t(`weekdays.${WEEKDAYS[row.day].toLowerCase()}`)}
                </label>
                <Input
                  type="time"
                  value={row.open}
                  disabled={!row.enabled}
                  onChange={(event) =>
                    form.setScheduleDraft({
                      ...currentDraft,
                      rows: currentDraft.rows.map((entry) =>
                        entry.day === row.day
                          ? { ...entry, open: event.target.value }
                          : entry,
                      ),
                    })
                  }
                  aria-label={t("takeover.dayOpens", {
                    day: t(`weekdays.${WEEKDAYS[row.day].toLowerCase()}`),
                  })}
                  className="w-28"
                />
                <span className="text-sm text-muted-foreground">
                  {t("takeover.to")}
                </span>
                <Input
                  type="time"
                  value={row.close}
                  disabled={!row.enabled}
                  onChange={(event) =>
                    form.setScheduleDraft({
                      ...currentDraft,
                      rows: currentDraft.rows.map((entry) =>
                        entry.day === row.day
                          ? { ...entry, close: event.target.value }
                          : entry,
                      ),
                    })
                  }
                  aria-label={t("takeover.dayCloses", {
                    day: t(`weekdays.${WEEKDAYS[row.day].toLowerCase()}`),
                  })}
                  className="w-28"
                />
              </div>
            ))}
            <p className="text-[13px] text-muted-foreground">
              {t("takeover.timezoneHint", { timezone: currentDraft.timezone })}
            </p>
            {form.autoMode && !derived.scheduleValid && (
              <p role="alert" className="text-sm text-destructive">
                {t("takeover.invalidHours")}
              </p>
            )}
          </div>
        </SettingsRow>
      )}
    </SettingsSection>
  );
}

function ProviderSelectRow({ config }: ConfigViewProps) {
  const { saved, form, catalog, derived, mutations } = config;
  const t = useTranslations("agentConfig");
  return (
    <SettingsRow
      label={t("config.provider")}
      htmlFor="provider"
      description={t("config.providerHint")}
    >
      <Select
        value={form.provider}
        onValueChange={(value) => {
          const next = value as Provider;
          if (next !== form.provider) {
            form.setApiKey("");
            form.setApiKeyLocked(next === saved.provider && saved.hasKey);
            form.setBaseUrl(defaultBaseUrlFor(next));
            form.setBaseUrlLocked(next === "openai" || next === "gemini");
          }
          if (next === "neon") {
            form.setEnabled(false);
            form.setModel(
              saved.provider === "neon" ? saved.model : AGENT_MODELS.answer.id,
            );
            form.setReasoningEffort(
              saved.provider === "neon"
                ? saved.reasoningEffort
                : AGENT_MODELS.answer.reasoningEffort,
            );
          }
          mutations.clearTestResult();
          catalog.setModelsError(null);
          mutations.setConfirmingActivate(false);
          catalog.setFetchedModels(null);
          catalog.setModelRecoveryUrl(null);
          catalog.setCatalogRefreshedAt(null);
          form.setManualModel(next === "custom");
          form.setManualEffort(next === "custom");
          mutations.setStatus(null);
          form.setProvider(next);
        }}
      >
        <SelectTrigger id="provider" className="w-full max-w-sm">
          <span>{derived.providerLabel}</span>
        </SelectTrigger>
        <SelectContent>
          {Object.entries(providerLabels(t)).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingsRow>
  );
}

function BaseUrlRow({ config }: ConfigViewProps) {
  const { saved, form, catalog, mutations } = config;
  const t = useTranslations("agentConfig");
  return (
    <SettingsRow
      label={t("config.baseUrl")}
      htmlFor="baseUrl"
      description={
        form.provider === "openai"
          ? t("config.baseUrlOpenaiHint")
          : t("config.baseUrlHint")
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id="baseUrl"
          value={form.baseUrl}
          disabled={form.baseUrlLocked}
          onChange={(event) => {
            const nextBaseUrl = event.target.value;
            form.setBaseUrl(nextBaseUrl);
            if (
              config.derived.savedKeyApplies &&
              normalizedBaseUrl(form.provider, nextBaseUrl) !==
                normalizedBaseUrl(saved.provider, saved.baseUrl)
            ) {
              form.setApiKey("");
              form.setApiKeyLocked(false);
            }
            catalog.setFetchedModels(null);
            catalog.setModelsError(null);
            mutations.clearTestResult();
            mutations.setStatus(null);
          }}
          onBlur={() => {
            if (form.baseUrl.trim()) form.setBaseUrlLocked(true);
          }}
          placeholder="https://api.openai.com/v1"
          autoComplete="off"
          className="max-w-md"
        />
        {(form.baseUrlLocked ||
          (saved.provider === form.provider && saved.baseUrl) ||
          form.baseUrl) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={
              form.baseUrlLocked
                ? t("config.editEndpoint")
                : t("config.lockEndpoint")
            }
            onClick={() => form.setBaseUrlLocked(!form.baseUrlLocked)}
          >
            {form.baseUrlLocked ? t("common.edit") : t("common.done")}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t("config.resetEndpoint")}
          onClick={() => {
            const defaultBaseUrl =
              form.provider === "openai" ? OPENAI_BASE_URL : "";
            form.setBaseUrl(defaultBaseUrl);
            form.setBaseUrlLocked(
              saved.provider === form.provider &&
                normalizedBaseUrl(form.provider, defaultBaseUrl) ===
                  normalizedBaseUrl(saved.provider, saved.baseUrl),
            );
            catalog.setFetchedModels(null);
            catalog.setModelsError(null);
            mutations.clearTestResult();
            mutations.setStatus(null);
          }}
        >
          {t("config.reset")}
        </Button>
      </div>
    </SettingsRow>
  );
}

function ApiKeyRow({ config }: ConfigViewProps) {
  const { saved, form, catalog, derived, mutations } = config;
  const t = useTranslations("agentConfig");
  return (
    <SettingsRow
      label={
        form.provider === "gemini"
          ? t("config.geminiApiKey")
          : t("config.apiKey")
      }
      htmlFor="apiKey"
      description={apiKeyDescription(
        saved,
        form.provider,
        derived.savedKeyApplies,
        t,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id="apiKey"
          type="password"
          value={form.apiKey}
          disabled={form.apiKeyLocked}
          onChange={(event) => {
            form.setApiKey(event.target.value);
            catalog.setFetchedModels(null);
            catalog.setModelsError(null);
            mutations.clearTestResult();
            mutations.setStatus(null);
          }}
          onBlur={() => {
            if (form.apiKey.trim()) form.setApiKeyLocked(true);
          }}
          placeholder={apiKeyPlaceholder(
            saved,
            form.provider,
            derived.savedKeyApplies,
          )}
          autoComplete="new-password"
          className="max-w-md"
        />
        {(form.apiKeyLocked || derived.savedKeyApplies || form.apiKey) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={
              form.apiKeyLocked
                ? t("config.editApiKey")
                : t("config.lockApiKey")
            }
            onClick={() => form.setApiKeyLocked(!form.apiKeyLocked)}
          >
            {form.apiKeyLocked ? t("common.edit") : t("common.done")}
          </Button>
        )}
      </div>
    </SettingsRow>
  );
}

function ChatGptPlanRow({ config }: ConfigViewProps) {
  const { saved, mutations } = config;
  const t = useTranslations("agentConfig");
  const router = useRouter();
  return (
    <SettingsRow
      label={t("config.chatgptPlanLabel")}
      description={t("config.chatgptPlanHint")}
    >
      {saved.openaiConnected ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted-foreground">
            {t("config.connectedToChatgpt")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => mutations.disconnectOpenAIMutation.mutate()}
            disabled={mutations.disconnectOpenAIMutation.isPending}
          >
            {mutations.disconnectOpenAIMutation.isPending
              ? t("config.disconnecting")
              : t("config.disconnect")}
          </Button>
        </div>
      ) : saved.openaiOAuthReady ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-oai-siwc-button=""
          onClick={() => router.push("/auth/openai/start")}
        >
          {t("config.continueWithChatgpt")}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("config.chatgptNotConfigured")}
        </p>
      )}
    </SettingsRow>
  );
}

function ProviderRows({ config }: ConfigViewProps) {
  const { form } = config;
  return (
    <>
      <ProviderSelectRow config={config} />
      {form.provider !== "neon" && (
        <>
          {form.provider !== "gemini" && <BaseUrlRow config={config} />}
          <ApiKeyRow config={config} />
          {form.provider === "openai" && <ChatGptPlanRow config={config} />}
        </>
      )}
    </>
  );
}

function ModelControls({ config }: ConfigViewProps) {
  const { form, catalog, derived, mutations } = config;
  const t = useTranslations("agentConfig");

  function chooseModel(modelId: string) {
    form.setModel(modelId);
    form.setManualModel(false);
    mutations.clearTestResult();
    mutations.setStatus(null);
    const selected = catalog.fetchedModels?.find(
      (available) => available.id === modelId,
    );
    if (selected && selected.reasoningEfforts.length > 0) {
      form.setManualEffort(false);
      form.setReasoningEffort((current) =>
        selected.reasoningEfforts.includes(current)
          ? current
          : (selected.reasoningEfforts[0] ?? "none"),
      );
    } else if (selected) {
      form.setManualEffort(true);
    } else {
      form.setManualEffort(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {form.provider !== "custom" &&
      catalog.fetchedModels?.length &&
      !form.manualModel ? (
        <Combobox
          items={catalog.fetchedModels}
          value={derived.selectedFetchedModel ?? null}
          itemToStringLabel={(availableModel) => availableModel.name}
          filter={(availableModel, query) =>
            `${availableModel.name} ${availableModel.id}`
              .toLowerCase()
              .includes(query.toLowerCase())
          }
          onValueChange={(availableModel) => {
            if (availableModel) chooseModel(availableModel.id);
          }}
          autoHighlight
        >
          <ComboboxInput
            id="model"
            aria-label={t("config.searchModelsLabel")}
            placeholder={t("config.searchModelsPlaceholder")}
            className="w-full max-w-[34rem]"
          />
          <ComboboxContent sideOffset={6}>
            <ComboboxList>
              {(availableModel) => (
                <ComboboxItem key={availableModel.id} value={availableModel}>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate font-medium">
                      {availableModel.name}
                    </span>
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {availableModel.id}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {costSummary(availableModel, t)}
                    </span>
                    {availableModel.unavailableReason ===
                      "paid_plan_required" && (
                      <span className="text-xs text-warning-text">
                        {t("config.needsCredits")}
                      </span>
                    )}
                    {availableModel.unavailableReason &&
                      availableModel.unavailableReason !==
                        "paid_plan_required" && (
                        <span className="text-xs text-warning-text">
                          {t("config.unavailable")}
                        </span>
                      )}
                  </span>
                  <ComboboxItemIndicator className="flex items-center justify-center text-primary">
                    <CheckIcon aria-hidden />
                  </ComboboxItemIndicator>
                </ComboboxItem>
              )}
            </ComboboxList>
            <ComboboxEmpty>{t("config.noMatchingModels")}</ComboboxEmpty>
          </ComboboxContent>
        </Combobox>
      ) : (
        <Input
          id="model"
          value={form.model}
          onChange={(event) => {
            form.setModel(event.target.value);
            form.setManualModel(true);
            form.setManualEffort(form.provider === "custom");
            mutations.clearTestResult();
            mutations.setStatus(null);
          }}
          placeholder={
            form.provider === "neon" ? AGENT_MODELS.answer.id : "gpt-4o-mini"
          }
          className="max-w-md"
        />
      )}
      <Button
        type="button"
        variant="outline"
        onClick={catalog.fetchModels}
        disabled={
          catalog.fetchingModels ||
          (form.provider !== "neon" && !form.baseUrl.trim())
        }
      >
        {catalog.fetchingModels
          ? t("config.updating")
          : catalog.catalogRefreshedAt
            ? t("config.updateModels")
            : t("config.fetchModels")}
      </Button>
      {form.provider !== "custom" && catalog.fetchedModels?.length ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => form.setManualModel((manual) => !manual)}
        >
          {form.manualModel
            ? t("config.chooseFetched")
            : t("config.enterModelId")}
        </Button>
      ) : null}
    </div>
  );
}

function ModelCatalogNotes({ config }: ConfigViewProps) {
  const { form, catalog, derived } = config;
  const t = useTranslations("agentConfig");
  return (
    <>
      {catalog.fetchedModels && catalog.fetchedModels.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("config.modelsSaved", { count: catalog.fetchedModels.length })}
          {form.provider === "custom"
            ? t("config.manualCustomHint")
            : t("config.selectModelHint")}
          {catalog.catalogRefreshedAt
            ? t("config.lastUpdated", {
                date: catalogTime(catalog.catalogRefreshedAt),
              })
            : ""}
        </p>
      )}
      {catalog.catalogRefreshedAt &&
        catalog.fetchedModels?.length === 0 &&
        !catalog.modelsError && (
          <p className="text-xs text-muted-foreground">
            {t("config.noModelsHint")}
          </p>
        )}
      {derived.selectedFetchedModel && (
        <p className="text-xs text-muted-foreground">
          {costSummary(derived.selectedFetchedModel, t)}
          {derived.selectedFetchedModel.unavailableReason ===
            "paid_plan_required" && ` · ${t("config.needsCredits")}`}
          {derived.selectedFetchedModel.unavailableReason &&
            derived.selectedFetchedModel.unavailableReason !==
              "paid_plan_required" &&
            ` · ${t("config.unavailable")}`}
        </p>
      )}
      {catalog.modelsError && (
        <p role="alert" className="text-sm text-destructive">
          {catalog.modelsError}{" "}
          {catalog.modelRecoveryUrl && (
            <a
              href={catalog.modelRecoveryUrl}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4"
            >
              {t("config.manageCredits")}
            </a>
          )}
        </p>
      )}
    </>
  );
}

function ModelRow({ config }: ConfigViewProps) {
  const { form } = config;
  const t = useTranslations("agentConfig");
  return (
    <SettingsRow
      label={t("config.model")}
      htmlFor="model"
      description={
        form.provider === "custom"
          ? t("config.modelHintCustom")
          : form.provider === "gemini"
            ? t("config.modelHintGemini")
            : t("config.modelHint")
      }
    >
      <ModelControls config={config} />
      <ModelCatalogNotes config={config} />
    </SettingsRow>
  );
}

function ReasoningEffortSection({ config }: ConfigViewProps) {
  const { form, derived, mutations } = config;
  const t = useTranslations("agentConfig");
  return (
    <details className="group border-t border-foreground/10 px-4 py-3 md:px-5">
      <summary className="w-fit cursor-pointer text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:outline-none">
        {t("config.advancedSettings")}
        <span className="ml-2 font-normal text-muted-foreground">
          {t("config.reasoningEffortSummary", {
            effort: form.reasoningEffort.trim() || "none",
          })}
        </span>
      </summary>
      <div className="pt-3">
        <SettingsRow
          label={t("config.reasoningEffort")}
          htmlFor="reasoningEffort"
          description={
            form.provider === "custom"
              ? t("config.effortCustomHint")
              : derived.selectedFetchedModel &&
                  derived.effortSuggestions.length === 0
                ? t("config.effortNoOptionsHint")
                : t("config.effortHint")
          }
          className="rounded-lg bg-muted/40"
        >
          {form.provider !== "custom" &&
          derived.effortSuggestions.length > 0 &&
          !form.manualEffort ? (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={form.reasoningEffort}
                onValueChange={(value) => {
                  form.setReasoningEffort(value ?? "");
                  mutations.clearTestResult();
                  mutations.setStatus(null);
                }}
              >
                <SelectTrigger id="reasoningEffort" className="w-full max-w-xs">
                  <span>
                    {form.reasoningEffort || t("config.chooseEffort")}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {derived.effortSuggestions.map((effort) => (
                    <SelectItem key={effort} value={effort}>
                      {effort}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                onClick={() => form.setManualEffort(true)}
              >
                {t("config.enterManually")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="reasoningEffort"
                value={form.reasoningEffort}
                onChange={(event) => {
                  form.setReasoningEffort(event.target.value);
                  mutations.clearTestResult();
                  mutations.setStatus(null);
                }}
                placeholder={form.provider === "openai" ? "low" : "none"}
                list={
                  form.provider === "custom" ? undefined : "effort-suggestions"
                }
                className="max-w-40"
              />
              {form.provider !== "custom" &&
                derived.effortSuggestions.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      if (
                        !derived.effortSuggestions.includes(
                          form.reasoningEffort,
                        )
                      ) {
                        form.setReasoningEffort(
                          derived.effortSuggestions[0] ?? "none",
                        );
                      }
                      form.setManualEffort(false);
                    }}
                  >
                    {t("config.chooseSuggestion")}
                  </Button>
                )}
            </div>
          )}
          {form.provider !== "custom" && (
            <datalist id="effort-suggestions">
              {derived.effortSuggestions.map((effort) => (
                <option key={effort} value={effort} />
              ))}
            </datalist>
          )}
        </SettingsRow>
      </div>
    </details>
  );
}

function ConnectionTestRow({ config }: ConfigViewProps) {
  const { derived, mutations } = config;
  const t = useTranslations("agentConfig");
  const { testResult } = mutations;
  return (
    <SettingsRow
      label={t("config.connectionTest")}
      description={t("config.connectionTestHint")}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => mutations.testMutation.mutate()}
          disabled={mutations.testMutation.isPending || !derived.canTest}
        >
          {mutations.testMutation.isPending
            ? t("config.testing")
            : t("config.testConnection")}
        </Button>
        {testResult && (
          <p
            role={testResult.ok ? "status" : "alert"}
            className={cn(
              "flex items-center gap-1.5 text-sm",
              testResult.ok
                ? "text-green-700 dark:text-green-400"
                : "text-destructive",
            )}
          >
            {testResult.ok ? (
              <CheckCircle2Icon className="size-4 shrink-0" aria-hidden />
            ) : (
              <TriangleAlertIcon className="size-4 shrink-0" aria-hidden />
            )}
            {testResult.ok
              ? t("config.connectedWithLatency", {
                  latency: testResult.latencyMs
                    ? t("config.latencyMs", { ms: testResult.latencyMs })
                    : "",
                })
              : t("config.connectFailed", { error: testResult.error ?? "" })}
          </p>
        )}
      </div>
    </SettingsRow>
  );
}

function SaveActions({ config }: ConfigViewProps) {
  const { saved, form, derived, mutations } = config;
  const t = useTranslations("agentConfig");
  const {
    status,
    confirmingActivate,
    confirmingRemove,
    setStatus,
    setConfirmingActivate,
    setConfirmingRemove,
    updateMutation,
    removeMutation,
  } = mutations;

  function scheduleError() {
    setStatus(t("takeover.invalidHours"));
  }

  return (
    <>
      <SettingsRow
        label={t("config.useSelectedProvider")}
        htmlFor="agentModelEnabled"
        description={
          derived.custom
            ? t("config.useSelectedHint")
            : t("config.gatewayActiveHint", { name: GATEWAY_NAME })
        }
      >
        <Switch
          id="agentModelEnabled"
          checked={form.enabled}
          onCheckedChange={(checked) => {
            form.setEnabled(checked);
            if (checked) setConfirmingActivate(false);
          }}
          disabled={!derived.custom}
        />
      </SettingsRow>

      <div className="flex flex-wrap items-center gap-3 bg-muted/15 p-4 md:p-5">
        <Button
          type="button"
          onClick={() => {
            if (form.autoMode && !derived.scheduleValid) {
              scheduleError();
              return;
            }
            if (derived.custom && !form.enabled) {
              setConfirmingActivate(true);
              return;
            }
            updateMutation.mutate();
          }}
          disabled={updateMutation.isPending || !derived.hasChanges}
        >
          {updateMutation.isPending
            ? t("common.saving")
            : t("common.saveChanges")}
        </Button>
        {confirmingActivate && derived.custom && !form.enabled && (
          <div className="flex w-full flex-wrap items-center gap-3 rounded-lg bg-muted/50 p-3">
            <p className="mr-auto text-sm text-muted-foreground">
              {t("config.confirmActivate", {
                provider: derived.providerLabel,
                model: form.model.trim() || t("config.selectedModel"),
              })}
            </p>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (form.autoMode && !derived.scheduleValid) {
                  setConfirmingActivate(false);
                  scheduleError();
                  return;
                }
                setConfirmingActivate(false);
                updateMutation.mutate();
              }}
              disabled={updateMutation.isPending}
            >
              {t("config.saveWithoutActivating")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (form.autoMode && !derived.scheduleValid) {
                  setConfirmingActivate(false);
                  scheduleError();
                  return;
                }
                setConfirmingActivate(false);
                updateMutation.mutate(true);
              }}
              disabled={updateMutation.isPending}
            >
              {t("config.saveAndActivate")}
            </Button>
          </div>
        )}
        {status &&
          status !== t("config.removedConfig") &&
          status !== t("config.removedLocal") && (
            <p role="status" className="text-sm text-muted-foreground">
              {status}
            </p>
          )}
        {(saved.hasKey || saved.provider !== "neon") && !confirmingRemove && (
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => setConfirmingRemove(true)}
            disabled={removeMutation.isPending}
          >
            {t("config.removeConfiguration")}
          </Button>
        )}
        {confirmingRemove && (
          <div className="flex w-full flex-wrap items-center gap-3 rounded-lg bg-muted/50 p-3">
            <p className="mr-auto text-sm text-muted-foreground">
              {t("config.confirmRemove", { name: GATEWAY_NAME })}
            </p>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirmingRemove(false)}
              disabled={removeMutation.isPending}
            >
              {t("config.keepConfiguration")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => removeMutation.mutate()}
              disabled={removeMutation.isPending}
            >
              {removeMutation.isPending
                ? t("config.removing")
                : t("common.remove")}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

function AgentConfigView({ config }: ConfigViewProps) {
  const { derived } = config;
  const t = useTranslations("agentConfig");
  return (
    <div className="flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-6 lg:px-6 lg:py-8">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex max-w-2xl items-start gap-3">
          <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15">
            {derived.savedCustomIsIncomplete ? (
              <TriangleAlertIcon className="size-4" aria-hidden="true" />
            ) : (
              <CheckCircle2Icon className="size-4" aria-hidden="true" />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="font-display text-2xl tracking-[-0.03em]">
              {t("title")}
            </h1>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
              {t("config.pageDescription")}
            </p>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl bg-card px-4 py-4 text-sm text-card-foreground shadow-sm ring-1 ring-foreground/10 sm:px-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary shadow-[0_0_0_3px] shadow-primary/10" />
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <span className="font-medium">
              {t("config.activeForNewVisitors")}
            </span>
            <span className="max-w-full min-w-0 truncate text-muted-foreground sm:max-w-[28rem]">
              {derived.activeModelLabel}
            </span>
          </div>
          {derived.savedCustomIsIncomplete && (
            <span className="rounded-full bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive">
              {t("config.incompleteSetup")}
            </span>
          )}
        </div>
        {derived.hasChanges && (
          <span
            role="status"
            className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
          >
            {t("voice.unsavedChanges")}
          </span>
        )}
      </div>

      <AgentTemplateSection />

      <Tabs defaultValue="chat" className="gap-6">
        <TabsList
          variant="line"
          className="w-full justify-start gap-6 rounded-none border-b p-0"
        >
          <TabsTrigger
            value="chat"
            className="flex-none rounded-none px-0 py-2.5"
          >
            {t("title")}
          </TabsTrigger>
          <TabsTrigger
            value="voice"
            className="flex-none rounded-none px-0 py-2.5"
          >
            {t("voice.title")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="chat" className="flex flex-col gap-8">
          <AgentTakeOverSection config={config} />

          <SettingsSection
            id="agent-config"
            title={t("config.answerModel")}
            description={t("config.answerModelHint")}
          >
            <ProviderRows config={config} />
            <ModelRow config={config} />
            <ReasoningEffortSection config={config} />
            {derived.custom && <ConnectionTestRow config={config} />}
            <SaveActions config={config} />
          </SettingsSection>
        </TabsContent>

        <TabsContent value="voice" className="flex flex-col gap-8">
          <VoiceAiSection />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function AgentConfigScreen() {
  const t = useTranslations("agentConfig");
  const queryClient = useQueryClient();
  const {
    data: saved,
    isPending,
    refetch,
  } = useQuery(orpc.agentConfig.get.queryOptions());

  const form = useAgentConfigForm(saved);
  const catalog = useAgentConfigCatalog({
    provider: form.provider,
    baseUrl: form.baseUrl,
    apiKey: form.apiKey,
    seeded: form.seeded,
    setManualModel: form.setManualModel,
    setManualEffort: form.setManualEffort,
  });
  const mutations = useAgentConfigMutations({
    queryClient,
    saved,
    form,
    catalog,
  });

  if (isPending) return <AgentConfigSkeleton label={t("config.loading")} />;
  if (!saved)
    return (
      <div className="w-full max-w-5xl px-4 py-6 lg:px-6 lg:py-8">
        <LoadError onRetry={() => void refetch()} />
      </div>
    );

  const derived = deriveAgentConfigState({
    saved,
    form,
    catalog,
    t,
  });

  return (
    <AgentConfigView config={{ saved, form, catalog, mutations, derived }} />
  );
}
