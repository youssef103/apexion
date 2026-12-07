"use client";
import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Badge,
  Button,
  Input,
  Switch,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  type UpdateVoiceAiConfigInput,
  type VoiceAiConfig,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { LoadError } from "@/components/loading/load-error";
import { LoadingRegion } from "@/components/loading/loading-layouts";
import { VoiceSettingsSkeleton } from "./agent-config-skeleton";
import {
  CHAT_MODELS,
  VOICES,
  VOICE_MODELS,
  languageLabel,
} from "@/platform/voice/catalog";
import {
  LanguageDialog,
  ModelDialog,
  VoiceModelDialog,
  VoicePickerDialog,
} from "./voice-ai-dialogs";
import {
  OutboundPanel,
  PhoneNumberPanel,
  WebCallPanel,
} from "@/components/ui/voice-ai-call-panel";
import {
  ActionsPanel,
  AdvancedPanel,
  Field,
  KnowledgeBasePanel,
  PostCallPanel,
  ToggleRow,
  TranslationPanel,
  defaultActions,
  defaultAdvanced,
  defaultOutbound,
  defaultPostCall,
  defaultReporting,
  type AdvancedSection,
  type OutboundSection,
  type PostCallSection,
  type ReportingSection,
  type VoiceSection,
} from "./voice-ai-panels";

type DialogName = "voice" | "voiceModel" | "model" | "language" | null;

function section<T>(value: unknown, fallback: T): T {
  if (value && typeof value === "object")
    return { ...fallback, ...(value as Partial<T>) };
  return fallback;
}

function toInput(config: VoiceAiConfig): UpdateVoiceAiConfigInput {
  return {
    agentName: config.agentName,
    voiceProvider: config.voiceProvider,
    voiceId: config.voiceId,
    voiceModel: config.voiceModel,
    model: config.model,
    languages: config.languages,
    timezone: config.timezone,
    prompt: config.prompt,
    welcomeMessage: config.welcomeMessage,
    whoSpeaksFirst: config.whoSpeaksFirst,
    pauseBeforeSpeakingSeconds: config.pauseBeforeSpeakingSeconds,
    knowledgeBaseId:
      config.knowledgeBaseId && config.knowledgeBaseId.trim() !== ""
        ? config.knowledgeBaseId
        : null,
    actions: config.actions,
    postCall: config.postCall,
    reporting: config.reporting,
    outbound: config.outbound,
    advanced: config.advanced,
  };
}

export function VoiceAiSection() {
  const t = useTranslations("agentConfig");
  const queryClient = useQueryClient();
  const {
    data: saved,
    isPending,
    refetch,
  } = useQuery(orpc.voiceAi.get.queryOptions());
  const [overrides, setOverrides] = useState<Partial<VoiceAiConfig>>({});
  const [dialog, setDialog] = useState<DialogName>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useMemo(
    () => (saved ? ({ ...saved, ...overrides } as VoiceAiConfig) : null),
    [saved, overrides],
  );

  const save = useMutation({
    mutationFn: async (config: VoiceAiConfig) => {
      setError(null);
      return client.voiceAi.update(toInput(config));
    },
    onSuccess: (savedConfig) => {
      queryClient.setQueryData(orpc.voiceAi.get.queryKey(), savedConfig);
      setOverrides({});
    },
    onError: (cause: unknown) => {
      setError(cause instanceof Error ? cause.message : t("voice.saveFailed"));
    },
  });

  const dirty = useMemo(() => {
    if (!saved || !draft) return false;
    return JSON.stringify(toInput(saved)) !== JSON.stringify(toInput(draft));
  }, [saved, draft]);

  if (isPending)
    return (
      <LoadingRegion label={t("voice.loading")}>
        <VoiceSettingsSkeleton />
      </LoadingRegion>
    );
  if (!draft) return <LoadError onRetry={() => void refetch()} />;

  const patch = <K extends keyof VoiceAiConfig>(
    key: K,
    value: VoiceAiConfig[K],
  ) => {
    setOverrides((current) => ({ ...current, [key]: value }));
  };

  const voice = VOICES.find((entry) => entry.id === draft.voiceId);
  const voiceModel = VOICE_MODELS.find(
    (entry) => entry.id === draft.voiceModel,
  );
  const model = CHAT_MODELS.find((entry) => entry.id === draft.model);
  const actions = section<VoiceSection>(draft.actions, defaultActions);
  const postCall = section<PostCallSection>(draft.postCall, defaultPostCall);
  const reporting = section<ReportingSection & { target: string }>(
    draft.reporting,
    {
      ...defaultReporting,
      target: "English",
    },
  );
  const outbound = section<OutboundSection>(draft.outbound, defaultOutbound);
  const advanced = section<AdvancedSection>(draft.advanced, defaultAdvanced);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{t("voice.title")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("voice.description")}
        </p>
      </div>

      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog("voice")}
          >
            {t("voice.voice", { name: voice?.name ?? draft.voiceId })}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog("voiceModel")}
          >
            {t("voice.voiceModel", {
              name: voiceModel?.name ?? draft.voiceModel,
            })}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog("model")}
          >
            {t("voice.model", { name: model?.label ?? draft.model })}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog("language")}
          >
            {t("voice.language", { name: languageLabel(draft.languages) })}
          </Button>
          <Badge variant="outline">{draft.timezone}</Badge>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t("voice.agentName")} description={"\u00a0"}>
            <Input
              value={draft.agentName}
              onChange={(event) => patch("agentName", event.target.value)}
            />
          </Field>
          <Field
            label={t("voice.timezone")}
            description={t("voice.timezoneHint")}
          >
            <Input
              value={draft.timezone}
              onChange={(event) => patch("timezone", event.target.value)}
            />
          </Field>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {voiceModel?.costPerMinute ?? "$0.035/min"} ·{" "}
          {model?.costPerMinute ?? ""} · {t("voice.costHint")}
        </p>
      </div>

      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <Field
          label={t("voice.instructions")}
          description={t("voice.instructionsHint")}
        >
          <Textarea
            rows={7}
            value={draft.prompt}
            onChange={(event) => patch("prompt", event.target.value)}
          />
        </Field>
        <Field
          label={t("voice.welcomeMessage")}
          description={t("voice.welcomeHint")}
        >
          <Textarea
            rows={2}
            value={draft.welcomeMessage}
            onChange={(event) => patch("welcomeMessage", event.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-4">
          <ToggleRow
            label={t("voice.agentSpeaksFirst")}
            checked={draft.whoSpeaksFirst === "ai"}
            onCheckedChange={(checked) =>
              patch("whoSpeaksFirst", checked ? "ai" : "caller")
            }
          />
          <Field
            label={t("voice.pauseBeforeSpeaking")}
            description={t("voice.pauseHint")}
          >
            <Input
              type="number"
              min={0}
              max={5}
              className="max-w-24"
              value={draft.pauseBeforeSpeakingSeconds}
              onChange={(event) =>
                patch(
                  "pauseBeforeSpeakingSeconds",
                  Number(event.target.value) || 0,
                )
              }
            />
          </Field>
        </div>
      </div>

      <WebCallPanel
        welcomeMessage={draft.welcomeMessage}
        whoSpeaksFirst={draft.whoSpeaksFirst}
        pauseBeforeSpeakingSeconds={draft.pauseBeforeSpeakingSeconds}
      />

      <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <Accordion multiple defaultValue={[]} className="w-full">
          <AccordionItem value="actions">
            <AccordionTrigger>{t("voice.actions")}</AccordionTrigger>
            <AccordionContent>
              <ActionsPanel
                value={actions}
                onChange={(value) => patch("actions", value)}
              />
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="knowledge">
            <AccordionTrigger>{t("voice.knowledgeBase")}</AccordionTrigger>
            <AccordionContent>
              <KnowledgeBasePanel
                value={draft.knowledgeBaseId ?? ""}
                onChange={(value) => patch("knowledgeBaseId", value)}
                hasKnowledge={
                  (saved as { hasKnowledge?: boolean }).hasKnowledge ?? true
                }
              />
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="translation">
            <AccordionTrigger>{t("voice.translation")}</AccordionTrigger>
            <AccordionContent>
              <TranslationPanel
                value={reporting}
                onChange={(value) => patch("reporting", value)}
                languages={draft.languages}
              />
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="post-call">
            <AccordionTrigger>{t("voice.postCall")}</AccordionTrigger>
            <AccordionContent>
              <PostCallPanel
                value={postCall}
                onChange={(value) => patch("postCall", value)}
              />
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="reporting">
            <AccordionTrigger>{t("voice.reporting")}</AccordionTrigger>
            <AccordionContent>
              <ToggleRow
                label={t("voice.performanceEmail")}
                checked={reporting.enabled}
                onCheckedChange={(enabled) =>
                  patch("reporting", { ...reporting, enabled })
                }
              />
              <Field label={t("voice.sendReportsTo")}>
                <Input
                  type="email"
                  value={reporting.email}
                  placeholder="owner@example.com"
                  onChange={(event) =>
                    patch("reporting", {
                      ...reporting,
                      email: event.target.value,
                    })
                  }
                />
              </Field>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="outbound">
            <AccordionTrigger>{t("voice.outboundSettings")}</AccordionTrigger>
            <AccordionContent>
              {!outbound.enabled ? (
                <p className="text-xs text-muted-foreground">
                  {t("voice.outboundDisabledHint")}
                </p>
              ) : null}
              <Field
                label={t("voice.aiDisclosure")}
                description={t("voice.aiDisclosureHint")}
              >
                <Textarea
                  rows={2}
                  value={outbound.disclosure}
                  onChange={(event) =>
                    patch("outbound", {
                      ...outbound,
                      disclosure: event.target.value,
                    })
                  }
                />
              </Field>
              <ToggleRow
                label={t("voice.enableOutbound")}
                checked={outbound.enabled}
                onCheckedChange={(enabled) =>
                  patch("outbound", { ...outbound, enabled })
                }
              />
            </AccordionContent>
          </AccordionItem>
          {showAdvanced
            ? (
                [
                  ["call-settings", t("advanced.callSettingsTitle"), "call"],
                  ["recording", t("advanced.recordingTitle"), "recording"],
                  [
                    "agent-behavior",
                    t("advanced.agentBehaviorTitle"),
                    "behavior",
                  ],
                  [
                    "transcription-speech",
                    t("advanced.transcriptionTitle"),
                    "transcription",
                  ],
                  ["voice-settings", t("advanced.voiceSettingsTitle"), "voice"],
                  [
                    "system-prompts",
                    t("advanced.systemPromptsTitle"),
                    "prompts",
                  ],
                ] as const
              ).map(([id, title, section]) => (
                <AccordionItem key={id} value={id}>
                  <AccordionTrigger>{title}</AccordionTrigger>
                  <AccordionContent>
                    <AdvancedPanel
                      only={section}
                      value={advanced}
                      onChange={(value) => patch("advanced", value)}
                    />
                  </AccordionContent>
                </AccordionItem>
              ))
            : null}
        </Accordion>
        <div className="flex items-center gap-2 pt-3 text-sm">
          <Switch
            id="show-advanced-voice-settings"
            checked={showAdvanced}
            onCheckedChange={setShowAdvanced}
          />
          <label htmlFor="show-advanced-voice-settings">
            {t("voice.showAdvanced")}
          </label>
          <span className="text-xs text-muted-foreground">
            {t("voice.showAdvancedHint")}
          </span>
        </div>
      </div>

      <PhoneNumberPanel />

      <OutboundPanel />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          onClick={() => save.mutate(draft)}
          disabled={!dirty || save.isPending}
        >
          {save.isPending ? t("voice.saving") : t("voice.saveSettings")}
        </Button>
        {dirty ? (
          <span role="status" className="text-sm text-muted-foreground">
            {t("voice.unsavedChanges")}
          </span>
        ) : null}
        {error ? (
          <span role="alert" className="text-sm text-destructive">
            {error}
          </span>
        ) : null}
      </div>

      <VoicePickerDialog
        open={dialog === "voice"}
        onOpenChange={(open) => setDialog(open ? "voice" : null)}
        voiceId={draft.voiceId}
        speed={advanced.voiceSpeed}
        onSave={(voiceId) => {
          const entry = VOICES.find((item) => item.id === voiceId);
          patch("voiceId", voiceId);
          if (entry) patch("voiceProvider", entry.provider);
        }}
      />
      <VoiceModelDialog
        open={dialog === "voiceModel"}
        onOpenChange={(open) => setDialog(open ? "voiceModel" : null)}
        value={draft.voiceModel}
        onSave={(value) => patch("voiceModel", value)}
      />
      <ModelDialog
        open={dialog === "model"}
        onOpenChange={(open) => setDialog(open ? "model" : null)}
        value={draft.model}
        onSave={(value) => patch("model", value)}
      />
      <LanguageDialog
        open={dialog === "language"}
        onOpenChange={(open) => setDialog(open ? "language" : null)}
        languages={draft.languages}
        onSave={(languages) => patch("languages", languages)}
      />
    </div>
  );
}
