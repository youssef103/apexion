"use client";
import { useTranslations } from "next-intl";

import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Switch,
  Textarea,
} from "@systemcraft/design-system/components";
import { LANGUAGES, VOICES } from "@/lib/voice/catalog";

export type VoiceAction = {
  id: string;
  name: string;
  trigger: string;
  enabled: boolean;
};
export type VoiceSection = {
  items: VoiceAction[];
  spamGuard: boolean;
  hangupPrompt: string;
};
export type PostCallSection = {
  summaryToNotes: boolean;
  emailNotifications: boolean;
  recipients: string[];
  workflowId: string;
};
export type ReportingSection = { enabled: boolean; email: string };
export type OutboundSection = {
  enabled: boolean;
  disclosure: string;
  intent: string;
};
export type PronunciationEntry = { id: string; word: string; say: string };
export type AdvancedSection = {
  maxCallMinutes: number;
  idleReminders: boolean;
  idleSeconds: number;
  idleRepeat: number;
  silenceSeconds: number;
  waitBeforeSpeaking: number;
  recordWebCalls: boolean;
  recordWhatsappCalls: boolean;
  responseSpeed: number;
  dynamicResponse: boolean;
  interruptionSensitivity: number;
  temperature: number;
  backchanneling: boolean;
  silentOnHold: boolean;
  transcriptionMode: "Fast" | "Accurate" | "Custom";
  vocabulary: string;
  boostedKeywords: string;
  pronunciation: PronunciationEntry[];
  noiseCancellation: string;
  backgroundSound: string;
  voiceSpeed: number;
  voiceStability: number;
  voiceVolume: number;
  normalizeSpeech: boolean;
  dynamicVoiceSpeed: boolean;
  systemPrompts: { id: string; title: string; body: string }[];
};

export const defaultActions: VoiceSection = {
  items: [],
  spamGuard: false,
  hangupPrompt: "Thanks for calling. Have a great day.",
};
export const defaultPostCall: PostCallSection = {
  summaryToNotes: true,
  emailNotifications: true,
  recipients: ["all-admins"],
  workflowId: "",
};
export const defaultReporting: ReportingSection = { enabled: false, email: "" };
export const defaultOutbound: OutboundSection = {
  enabled: false,
  disclosure: "This call is handled by an AI agent.",
  intent: "general",
};
export const defaultAdvanced: AdvancedSection = {
  maxCallMinutes: 15,
  idleReminders: true,
  idleSeconds: 4,
  idleRepeat: 1,
  silenceSeconds: 15,
  waitBeforeSpeaking: 0,
  recordWebCalls: false,
  recordWhatsappCalls: false,
  responseSpeed: 1,
  dynamicResponse: false,
  interruptionSensitivity: 0.75,
  temperature: 0,
  backchanneling: false,
  silentOnHold: false,
  transcriptionMode: "Accurate",
  vocabulary: "General",
  boostedKeywords: "",
  pronunciation: [],
  noiseCancellation: "Remove noise",
  backgroundSound: "None",
  voiceSpeed: 1,
  voiceStability: 85,
  voiceVolume: 1,
  normalizeSpeech: true,
  dynamicVoiceSpeed: false,
  systemPrompts: [
    {
      id: "datetime",
      title: "Date & time awareness",
      body: "The current date and time in {{voiceAiTimezone}} is {{voiceAiCurrentTime}}.",
    },
    {
      id: "numbers",
      title: "Numbers & symbols speech rules",
      body: "When confirming numeric and address information, read digits clearly and confirm each value once.",
    },
    {
      id: "email",
      title: "Email confirmation process",
      body: "When confirming an email address, use a natural conversational tone and read it one character group at a time.",
    },
  ],
};

export function Field({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 py-2">
      <span className="text-sm font-medium">{label}</span>
      {description ? (
        <span className="text-xs text-muted-foreground">{description}</span>
      ) : null}
      {children}
    </div>
  );
}

export function ToggleRow({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description ? (
          <span className="text-xs text-muted-foreground">{description}</span>
        ) : null}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-label={label}
      />
    </div>
  );
}

export function NumberRow({
  label,
  description,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={label} description={description}>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          className="max-w-32"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next))
              onChange(Math.min(max, Math.max(min, next)));
          }}
        />
        {suffix ? (
          <span className="text-xs text-muted-foreground">{suffix}</span>
        ) : null}
      </div>
    </Field>
  );
}

export function ActionsPanel({
  value,
  onChange,
}: {
  value: VoiceSection;
  onChange: (value: VoiceSection) => void;
}) {
  const t = useTranslations("agentConfig");
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 py-2">
        <span className="text-sm font-medium">{t("panels.actions")}</span>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            onChange({
              ...value,
              items: [
                ...value.items,
                {
                  id: crypto.randomUUID(),
                  name: t("panels.newAction"),
                  trigger: "manual",
                  enabled: true,
                },
              ],
            })
          }
        >
          {t("panels.newAction")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("panels.actionsHint")}</p>
      {value.items.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">
          {t("panels.noActions")}
        </p>
      ) : null}
      {value.items.map((item, index) => (
        <div
          key={item.id}
          className="flex flex-col gap-2 rounded-lg border border-foreground/10 p-3"
        >
          <div className="flex items-center gap-2">
            <Input
              aria-label={t("panels.actionName")}
              value={item.name}
              onChange={(event) =>
                onChange({
                  ...value,
                  items: value.items.map((entry, i) =>
                    i === index
                      ? { ...entry, name: event.target.value }
                      : entry,
                  ),
                })
              }
            />
            <Switch
              checked={item.enabled}
              aria-label={t("panels.actionEnabled")}
              onCheckedChange={(checked) =>
                onChange({
                  ...value,
                  items: value.items.map((entry, i) =>
                    i === index ? { ...entry, enabled: checked } : entry,
                  ),
                })
              }
            />
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                onChange({
                  ...value,
                  items: value.items.filter((_, i) => i !== index),
                })
              }
            >
              {t("common.remove")}
            </Button>
          </div>
          <Select
            value={item.trigger}
            onValueChange={(trigger) =>
              onChange({
                ...value,
                items: value.items.map((entry, i) =>
                  i === index
                    ? { ...entry, trigger: trigger ?? "manual" }
                    : entry,
                ),
              })
            }
          >
            <SelectTrigger
              aria-label={t("panels.actionTrigger")}
              className="max-w-64"
            >
              <SelectValueFallback value={item.trigger} />
            </SelectTrigger>
            <SelectContent>
              {[
                "manual",
                "book appointment",
                "transfer to human",
                "collect details",
                "end call",
              ].map((trigger) => (
                <SelectItem key={trigger} value={trigger}>
                  {t(`panels.triggers.${trigger.replaceAll(" ", "_")}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ))}
      <ToggleRow
        label={t("panels.spamGuard")}
        description={t("panels.spamGuardHint")}
        checked={value.spamGuard}
        onCheckedChange={(spamGuard) => onChange({ ...value, spamGuard })}
      />
      <Field
        label={t("panels.hangupPrompt")}
        description={t("panels.hangupHint")}
      >
        <Textarea
          rows={2}
          value={value.hangupPrompt}
          onChange={(event) =>
            onChange({ ...value, hangupPrompt: event.target.value })
          }
        />
      </Field>
    </div>
  );
}

function SelectValueFallback({ value }: { value: string }) {
  return <span>{value}</span>;
}

export function KnowledgeBasePanel({
  value,
  onChange,
  hasKnowledge,
}: {
  value: string;
  onChange: (value: string) => void;
  hasKnowledge: boolean;
}) {
  const t = useTranslations("agentConfig");
  return (
    <Field
      label={t("panels.selectKnowledgeBase")}
      description={
        hasKnowledge
          ? t("panels.knowledgeHint")
          : t("panels.knowledgeEmptyHint")
      }
    >
      <Input
        value={value}
        placeholder={t("panels.knowledgePlaceholder")}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export function TranslationPanel({
  value,
  onChange,
  languages,
}: {
  value: ReportingSection & { target: string };
  onChange: (value: ReportingSection & { target: string }) => void;
  languages: readonly string[];
}) {
  const t = useTranslations("agentConfig");
  const enabledForVoice = languages.some((language) => language !== "English");
  return (
    <div className="flex flex-col gap-2">
      <ToggleRow
        label={t("panels.translateTranscript")}
        description={t("panels.translateHint")}
        checked={value.enabled}
        onCheckedChange={(enabled) => onChange({ ...value, enabled })}
      />
      {!enabledForVoice ? (
        <p className="text-xs text-muted-foreground">
          {t("panels.translateUnavailable")}
        </p>
      ) : null}
      <Select
        value={value.target || "English"}
        onValueChange={(target) =>
          onChange({ ...value, target: target ?? "English" })
        }
      >
        <SelectTrigger
          aria-label={t("panels.translationTarget")}
          className="max-w-64"
        >
          <SelectValueFallback value={value.target || "English"} />
        </SelectTrigger>
        <SelectContent>
          {LANGUAGES.slice(0, 20).map((language) => (
            <SelectItem key={language} value={language}>
              {language}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function PostCallPanel({
  value,
  onChange,
}: {
  value: PostCallSection;
  onChange: (value: PostCallSection) => void;
}) {
  const t = useTranslations("agentConfig");
  const recipients = [
    { id: "all-admins", label: t("panels.recipients.allAdmins") },
    { id: "all-users", label: t("panels.recipients.allUsers") },
    { id: "assigned", label: t("panels.recipients.assigned") },
    { id: "specific", label: t("panels.recipients.specific") },
    { id: "custom", label: t("panels.recipients.custom") },
  ];
  return (
    <div className="flex flex-col gap-1">
      <ToggleRow
        label={t("panels.saveSummaryToNotes")}
        checked={value.summaryToNotes}
        onCheckedChange={(summaryToNotes) =>
          onChange({ ...value, summaryToNotes })
        }
      />
      <ToggleRow
        label={t("panels.emailNotifications")}
        description={t("panels.emailNotificationsHint")}
        checked={value.emailNotifications}
        onCheckedChange={(emailNotifications) =>
          onChange({ ...value, emailNotifications })
        }
      />
      <Field label={t("panels.recipientsLabel")}>
        <div className="flex flex-wrap gap-2">
          {recipients.map((recipient) => {
            const checked = value.recipients.includes(recipient.id);
            return (
              <Button
                key={recipient.id}
                size="sm"
                variant={checked ? "secondary" : "outline"}
                onClick={() =>
                  onChange({
                    ...value,
                    recipients: checked
                      ? value.recipients.filter((id) => id !== recipient.id)
                      : [...value.recipients, recipient.id],
                  })
                }
              >
                {recipient.label}
              </Button>
            );
          })}
        </div>
      </Field>
      <Field
        label={t("panels.postCallWorkflows")}
        description={t("panels.postCallWorkflowsHint")}
      >
        <Input
          value={value.workflowId}
          placeholder={t("panels.workflowPlaceholder")}
          onChange={(event) =>
            onChange({ ...value, workflowId: event.target.value })
          }
        />
      </Field>
    </div>
  );
}

export function AdvancedPanel({
  value,
  onChange,
  only,
}: {
  value: AdvancedSection;
  onChange: (value: AdvancedSection) => void;
  only?:
    "call" | "recording" | "behavior" | "transcription" | "voice" | "prompts";
}) {
  const t = useTranslations("agentConfig");
  const patch = <K extends keyof AdvancedSection>(
    key: K,
    next: AdvancedSection[K],
  ) => onChange({ ...value, [key]: next });
  const show = (name: NonNullable<typeof only>) => !only || only === name;
  return (
    <div className="flex flex-col divide-y divide-foreground/10">
      {show("call") && (
        <div>
          <h3 className="pt-2 text-sm font-medium">
            {t("advanced.callSettingsTitle")}
          </h3>
          <NumberRow
            label={t("advanced.maxCallTime")}
            description={t("advanced.maxCallHint")}
            value={value.maxCallMinutes}
            min={1}
            max={120}
            suffix={t("advanced.minutes")}
            onChange={(next) => patch("maxCallMinutes", next)}
          />
          <ToggleRow
            label={t("advanced.idleReminders")}
            checked={value.idleReminders}
            onCheckedChange={(next) => patch("idleReminders", next)}
          />
          <div className="flex gap-2">
            <NumberRow
              label={t("advanced.idleTime")}
              value={value.idleSeconds}
              min={1}
              max={20}
              suffix={t("advanced.seconds")}
              onChange={(next) => patch("idleSeconds", next)}
            />
            <NumberRow
              label={t("advanced.repeat")}
              value={value.idleRepeat}
              min={1}
              max={5}
              suffix={t("advanced.times")}
              onChange={(next) => patch("idleRepeat", next)}
            />
          </div>
          <NumberRow
            label={t("advanced.endAfterSilence")}
            value={value.silenceSeconds}
            min={10}
            max={1800}
            suffix={t("advanced.seconds")}
            onChange={(next) => patch("silenceSeconds", next)}
          />
          <NumberRow
            label={t("advanced.waitBeforeSpeaking")}
            value={value.waitBeforeSpeaking}
            min={0}
            max={5}
            suffix={t("advanced.seconds")}
            onChange={(next) => patch("waitBeforeSpeaking", next)}
          />
        </div>
      )}
      {show("recording") && (
        <div>
          <h3 className="pt-2 text-sm font-medium">
            {t("advanced.recordingTitle")}
          </h3>
          <ToggleRow
            label={t("advanced.recordWebCalls")}
            description={t("advanced.retentionHint")}
            checked={value.recordWebCalls}
            onCheckedChange={(next) => patch("recordWebCalls", next)}
          />
          <ToggleRow
            label={t("advanced.recordWhatsappCalls")}
            description={t("advanced.retentionHint")}
            checked={value.recordWhatsappCalls}
            onCheckedChange={(next) => patch("recordWhatsappCalls", next)}
          />
          <p className="pb-2 text-xs text-muted-foreground">
            {t("advanced.phoneRecordingHint")}
          </p>
        </div>
      )}
      {show("behavior") && (
        <div>
          <h3 className="pt-2 text-sm font-medium">
            {t("advanced.agentBehaviorTitle")}
          </h3>
          <NumberRow
            label={t("advanced.responseSpeed")}
            value={value.responseSpeed}
            min={0}
            max={1}
            step={0.05}
            onChange={(next) => patch("responseSpeed", next)}
          />
          <ToggleRow
            label={t("advanced.dynamicResponse")}
            checked={value.dynamicResponse}
            onCheckedChange={(next) => patch("dynamicResponse", next)}
          />
          <NumberRow
            label={t("advanced.interruptionSensitivity")}
            value={value.interruptionSensitivity}
            min={0}
            max={1}
            step={0.05}
            onChange={(next) => patch("interruptionSensitivity", next)}
          />
          <NumberRow
            label={t("advanced.temperature")}
            description={t("advanced.temperatureHint")}
            value={value.temperature}
            min={0}
            max={1}
            step={0.05}
            onChange={(next) => patch("temperature", next)}
          />
          <ToggleRow
            label={t("advanced.backchanneling")}
            description={t("advanced.backchannelingHint")}
            checked={value.backchanneling}
            onCheckedChange={(next) => patch("backchanneling", next)}
          />
          <ToggleRow
            label={t("advanced.silentOnHold")}
            checked={value.silentOnHold}
            onCheckedChange={(next) => patch("silentOnHold", next)}
          />
        </div>
      )}
      {show("transcription") && (
        <div>
          <h3 className="pt-2 text-sm font-medium">
            {t("advanced.transcriptionTitle")}
          </h3>
          <Field label={t("advanced.transcriptionMode")}>
            <div className="flex gap-2">
              {(["Fast", "Accurate", "Custom"] as const).map((mode) => (
                <Button
                  key={mode}
                  size="sm"
                  variant={
                    value.transcriptionMode === mode ? "secondary" : "outline"
                  }
                  onClick={() => patch("transcriptionMode", mode)}
                >
                  {t(`advanced.transcriptionModes.${mode}`)}
                </Button>
              ))}
            </div>
          </Field>
          <Field label={t("advanced.vocabulary")}>
            <Select
              value={value.vocabulary}
              onValueChange={(next) => patch("vocabulary", next ?? "General")}
            >
              <SelectTrigger
                aria-label={t("advanced.vocabulary")}
                className="max-w-64"
              >
                <SelectValueFallback value={value.vocabulary} />
              </SelectTrigger>
              <SelectContent>
                {[
                  "General",
                  "Medical",
                  "Legal",
                  "Real estate",
                  "E-commerce",
                ].map((entry) => (
                  <SelectItem key={entry} value={entry}>
                    {t(`advanced.vocabularies.${entry.replaceAll(" ", "_")}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label={t("advanced.boostedKeywords")}
            description={t("advanced.boostedKeywordsHint")}
          >
            <Input
              value={value.boostedKeywords}
              placeholder={t("advanced.boostedKeywordsPlaceholder")}
              onChange={(event) => patch("boostedKeywords", event.target.value)}
            />
          </Field>
          <Field label={t("advanced.pronunciation")}>
            <div className="flex flex-col gap-2">
              {value.pronunciation.map((entry, index) => (
                <div key={entry.id} className="flex gap-2">
                  <Input
                    aria-label={t("advanced.word")}
                    value={entry.word}
                    placeholder={t("advanced.word")}
                    onChange={(event) =>
                      patch(
                        "pronunciation",
                        value.pronunciation.map((item, i) =>
                          i === index
                            ? { ...item, word: event.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                  <Input
                    aria-label={t("advanced.pronunciationLabel")}
                    value={entry.say}
                    placeholder={t("advanced.pronunciationLabel")}
                    onChange={(event) =>
                      patch(
                        "pronunciation",
                        value.pronunciation.map((item, i) =>
                          i === index
                            ? { ...item, say: event.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      patch(
                        "pronunciation",
                        value.pronunciation.filter((_, i) => i !== index),
                      )
                    }
                  >
                    {t("common.remove")}
                  </Button>
                </div>
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  patch("pronunciation", [
                    ...value.pronunciation,
                    { id: crypto.randomUUID(), word: "", say: "" },
                  ])
                }
              >
                {t("advanced.addEntry")}
              </Button>
            </div>
          </Field>
        </div>
      )}
      {show("voice") && (
        <div>
          <h3 className="pt-2 text-sm font-medium">
            {t("advanced.voiceSettingsTitle")}
          </h3>
          <Field
            label={t("advanced.noiseCancellation")}
            description={t("advanced.noiseCancellationHint")}
          >
            <div className="flex flex-wrap gap-2">
              {[
                "Do not remove noise",
                "Remove noise",
                "Remove noise + background speech",
              ].map((mode) => (
                <Button
                  key={mode}
                  size="sm"
                  variant={
                    value.noiseCancellation === mode ? "secondary" : "outline"
                  }
                  onClick={() => patch("noiseCancellation", mode)}
                >
                  {t(
                    `advanced.noiseModes.${mode.replaceAll(" ", "_").replaceAll("+", "plus")}`,
                  )}
                </Button>
              ))}
            </div>
          </Field>
          <Field
            label={t("advanced.backgroundSound")}
            description={t("advanced.backgroundSoundHint")}
          >
            <Select
              value={value.backgroundSound}
              onValueChange={(next) => patch("backgroundSound", next ?? "None")}
            >
              <SelectTrigger
                aria-label={t("advanced.backgroundSound")}
                className="max-w-64"
              >
                <SelectValueFallback value={value.backgroundSound} />
              </SelectTrigger>
              <SelectContent>
                {["None", "Office", "Coffee shop", "Rain", "White noise"].map(
                  (entry) => (
                    <SelectItem key={entry} value={entry}>
                      {t(`advanced.sounds.${entry.replaceAll(" ", "_")}`)}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </Field>
          <NumberRow
            label={t("advanced.voiceSpeed")}
            value={value.voiceSpeed}
            min={0.5}
            max={2}
            step={0.1}
            onChange={(next) => patch("voiceSpeed", next)}
          />
          <NumberRow
            label={t("advanced.voiceStability")}
            description={t("advanced.voiceStabilityHint")}
            value={value.voiceStability}
            min={0}
            max={100}
            onChange={(next) => patch("voiceStability", next)}
          />
          <NumberRow
            label={t("advanced.voiceVolume")}
            value={value.voiceVolume}
            min={0.2}
            max={2}
            step={0.1}
            onChange={(next) => patch("voiceVolume", next)}
          />
          <ToggleRow
            label={t("advanced.speechNormalization")}
            description={t("advanced.speechNormalizationHint")}
            checked={value.normalizeSpeech}
            onCheckedChange={(next) => patch("normalizeSpeech", next)}
          />
          <ToggleRow
            label={t("advanced.dynamicVoiceSpeed")}
            description={t("advanced.dynamicVoiceSpeedHint")}
            checked={value.dynamicVoiceSpeed}
            onCheckedChange={(next) => patch("dynamicVoiceSpeed", next)}
          />
        </div>
      )}
      {show("prompts") && (
        <div>
          <h3 className="pt-2 text-sm font-medium">
            {t("advanced.systemPromptsTitle")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t("advanced.systemPromptsHint")}
          </p>
          {value.systemPrompts.map((prompt, index) => (
            <Field key={prompt.id} label={prompt.title}>
              <Textarea
                rows={3}
                value={prompt.body}
                onChange={(event) =>
                  patch(
                    "systemPrompts",
                    value.systemPrompts.map((item, i) =>
                      i === index
                        ? { ...item, body: event.target.value }
                        : item,
                    ),
                  )
                }
              />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const original = defaultAdvanced.systemPrompts.find(
                    (item) => item.id === prompt.id,
                  );
                  if (original) {
                    patch(
                      "systemPrompts",
                      value.systemPrompts.map((item, i) =>
                        i === index ? original : item,
                      ),
                    );
                  }
                }}
              >
                {t("advanced.applyDefault")}
              </Button>
            </Field>
          ))}
        </div>
      )}
    </div>
  );
}

export function voiceLabel(id: string): string {
  return VOICES.find((entry) => entry.id === id)?.name ?? id;
}
