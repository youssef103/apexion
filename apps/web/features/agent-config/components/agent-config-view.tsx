"use client";

import { useTranslations } from "next-intl";
import { CheckCircle2Icon, CheckIcon, TriangleAlertIcon } from "lucide-react";
import { useRouter } from "next/navigation";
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
  OPENAI_BASE_URL,
  AGENT_MODELS,
  type AgentConfig,
} from "@systemcraft/shared";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { VoiceAiSection } from "./voice-ai-section";
import { AgentTemplateSection } from "./agent-template-section";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { cn } from "@/lib/utils";
import {
  Provider,
  normalizedBaseUrl,
  costSummary,
  catalogTime,
  WEEKDAYS,
  defaultBaseUrlFor,
  apiKeyDescription,
  apiKeyPlaceholder,
  AgentConfigForm,
  useAgentConfigCatalog,
  useAgentConfigMutations,
  GATEWAY_NAME,
  providerLabels,
  deriveAgentConfigState,
} from "@/features/agent-config/lib/agent-config-state";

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
          <span className="flex items-center gap-2">
            {form.provider === "openai" || form.provider === "gemini" ? (
              <ProviderLogo provider={form.provider} size={16} />
            ) : null}
            {derived.providerLabel}
          </span>
        </SelectTrigger>
        <SelectContent>
          {Object.entries(providerLabels(t)).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {value === "openai" || value === "gemini" ? (
                <ProviderLogo provider={value} size={16} />
              ) : null}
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

export function AgentConfigView({ config }: ConfigViewProps) {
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
