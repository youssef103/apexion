"use client";
import { useTranslations } from "next-intl";

import { useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Switch,
} from "@systemcraft/design-system/components";
import {
  ACCENTS,
  CHAT_MODELS,
  LANGUAGES,
  SOLO_LANGUAGES,
  VOICES,
  VOICE_MODELS,
  compatibleVoices,
  incompatibleLanguages,
  type VoiceCatalogEntry,
} from "@/platform/voice/catalog";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { client } from "@/lib/orpc/client";

function SelectedText({ value }: { value: string }) {
  return <span className="truncate">{value}</span>;
}

/** Renders a sample with the configured provider; falls back visibly. */
export async function auditionVoice(
  entry: VoiceCatalogEntry,
  speed = 1,
): Promise<"provider" | "browser" | "unavailable"> {
  try {
    const result = await client.voiceAi.audition({ voiceId: entry.id });
    if (result.audioBase64) {
      const audio = new Audio(
        `data:${result.contentType};base64,${result.audioBase64}`,
      );
      await audio.play();
      return "provider";
    }
  } catch {
    // Fall through to the browser voice with an honest status message.
  }
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return "unavailable";
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(entry.sampleText);
  const match = window.speechSynthesis
    .getVoices()
    .find((voice) =>
      voice.lang
        .toLowerCase()
        .startsWith(entry.languages[0].toLowerCase().slice(0, 2)),
    );
  if (match) utterance.voice = match;
  utterance.rate = Math.min(2, Math.max(0.5, speed));
  window.speechSynthesis.speak(utterance);
  return "browser";
}

export function VoicePickerDialog({
  open,
  onOpenChange,
  voiceId,
  onSave,
  speed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voiceId: string;
  onSave: (voiceId: string) => void;
  speed: number;
}) {
  const t = useTranslations("agentConfig");
  const [draft, setDraft] = useState(voiceId);
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("all");
  const [language, setLanguage] = useState("all");
  const [accent, setAccent] = useState("all");
  const [gender, setGender] = useState("all");
  const [highQualityOnly, setHighQualityOnly] = useState(false);
  const [likedOnly, setLikedOnly] = useState(false);
  const [previewStatus, setPreviewStatus] = useState<string | null>(null);

  async function preview(entry: VoiceCatalogEntry) {
    const status = await auditionVoice(entry, speed);
    setPreviewStatus(
      status === "provider"
        ? t("voicePicker.playingProvider", { name: entry.name })
        : status === "browser"
          ? t("voicePicker.playingBrowser")
          : t("voicePicker.previewUnavailable"),
    );
  }

  const entries = compatibleVoices(language === "all" ? [] : [language]).filter(
    (entry) =>
      entry.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (provider === "all" || entry.provider === provider) &&
      (accent === "all" || entry.accent === accent) &&
      (gender === "all" || entry.gender === gender) &&
      (!highQualityOnly || entry.quality === "High Quality") &&
      (!likedOnly || entry.liked === true),
  );
  const current = VOICES.find((entry) => entry.id === draft);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("voicePicker.title")}</DialogTitle>
          <DialogDescription>{t("voicePicker.description")}</DialogDescription>
        </DialogHeader>
        {previewStatus ? (
          <p role="status" className="text-xs text-muted-foreground">
            {previewStatus}
          </p>
        ) : null}
        {current ? (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-muted p-3">
            <div className="flex flex-col">
              <span className="text-sm font-medium">
                {t("voicePicker.inUse", { name: current.name })}
              </span>
              <span className="text-xs text-muted-foreground">
                {current.providerLabel} · {current.languages.join(", ")}
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void preview(current)}
            >
              {t("voicePicker.play")}
            </Button>
          </div>
        ) : null}
        <div className="grid gap-2 sm:grid-cols-3">
          <Input
            aria-label={t("voicePicker.searchLabel")}
            placeholder={t("voicePicker.searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="sm:col-span-3"
          />
          <Select
            value={provider}
            onValueChange={(value) => setProvider(value ?? "all")}
          >
            <SelectTrigger aria-label={t("voicePicker.provider")}>
              <SelectedText
                value={
                  provider === "all" ? t("voicePicker.allProviders") : provider
                }
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t("voicePicker.allProviders")}
              </SelectItem>
              <SelectItem value="elevenlabs">
                <ProviderLogo provider="elevenlabs" size={16} />
                ElevenLabs
              </SelectItem>
              <SelectItem value="existing">
                <ProviderLogo provider="openai" size={16} />
                <ProviderLogo provider="gemini" size={16} />
                OpenAI / Gemini
              </SelectItem>
              <SelectItem value="chatterbox">
                <ProviderLogo provider="modal" size={16} />
                Chatterbox (Modal)
              </SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={language}
            onValueChange={(value) => setLanguage(value ?? "all")}
          >
            <SelectTrigger aria-label={t("voicePicker.language")}>
              <SelectedText
                value={
                  language === "all" ? t("voicePicker.allLanguages") : language
                }
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t("voicePicker.allLanguages")}
              </SelectItem>
              {LANGUAGES.map((entry) => (
                <SelectItem key={entry} value={entry}>
                  {entry}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={accent}
            onValueChange={(value) => setAccent(value ?? "all")}
          >
            <SelectTrigger aria-label={t("voicePicker.accent")}>
              <SelectedText
                value={accent === "all" ? t("voicePicker.allAccents") : accent}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("voicePicker.allAccents")}</SelectItem>
              {ACCENTS.map((entry) => (
                <SelectItem key={entry} value={entry}>
                  {entry}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={gender}
            onValueChange={(value) => setGender(value ?? "all")}
          >
            <SelectTrigger aria-label={t("voicePicker.gender")}>
              <SelectedText
                value={gender === "all" ? t("voicePicker.allGenders") : gender}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("voicePicker.allGenders")}</SelectItem>
              <SelectItem value="Female">{t("voicePicker.female")}</SelectItem>
              <SelectItem value="Male">{t("voicePicker.male")}</SelectItem>
              <SelectItem value="Neutral">
                {t("voicePicker.neutral")}
              </SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2 text-sm">
            <Switch
              id="voice-quality"
              checked={highQualityOnly}
              onCheckedChange={setHighQualityOnly}
            />
            <label htmlFor="voice-quality">
              {t("voicePicker.highQualityOnly")}
            </label>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Switch
              id="voice-liked"
              checked={likedOnly}
              onCheckedChange={setLikedOnly}
            />
            <label htmlFor="voice-liked">{t("voicePicker.likedOnly")}</label>
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto rounded-lg border border-foreground/10">
          {entries.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              {t("voicePicker.noMatches")}
            </p>
          ) : null}
          {entries.map((entry) => (
            <div
              key={entry.id}
              className={`flex items-center justify-between gap-3 border-b border-foreground/10 p-3 last:border-b-0 ${draft === entry.id ? "bg-primary/8" : ""}`}
            >
              <button
                type="button"
                className="min-w-0 flex-1 rounded-sm text-left transition-colors duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                onClick={() => setDraft(entry.id)}
              >
                <span className="block truncate text-sm font-medium">
                  {entry.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {entry.description}
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  <Badge variant="outline" className="gap-1">
                    {entry.provider === "elevenlabs" ? (
                      <ProviderLogo provider="elevenlabs" size={12} />
                    ) : null}
                    {entry.providerLabel}
                  </Badge>
                  <Badge variant="outline">{entry.quality}</Badge>
                  <Badge variant="outline">
                    {entry.accent} · {entry.gender}
                  </Badge>
                  <Badge variant="outline">
                    {entry.languages.slice(0, 3).join(", ")}
                    {entry.languages.length > 3
                      ? ` +${entry.languages.length - 3}`
                      : ""}
                  </Badge>
                </span>
              </button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={t("voicePicker.previewLabel", { name: entry.name })}
                onClick={() => void preview(entry)}
              >
                ▶
              </Button>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => {
              onSave(draft);
              onOpenChange(false);
            }}
          >
            {t("voicePicker.saveVoice")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function VoiceModelDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onSave: (value: string) => void;
}) {
  const t = useTranslations("agentConfig");
  const [draft, setDraft] = useState(value);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("voiceModelDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("voiceModelDialog.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto rounded-lg border border-foreground/10">
          {VOICE_MODELS.map((model) => (
            <button
              key={model.id}
              type="button"
              onClick={() => setDraft(model.id)}
              className={`flex w-full flex-col gap-1 border-b border-foreground/10 p-3 text-left last:border-b-0 ${draft === model.id ? "bg-primary/8" : ""}`}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                {model.name}
                {model.deprecated ? (
                  <Badge variant="outline">
                    {t("voiceModelDialog.deprecated")}
                  </Badge>
                ) : null}
              </span>
              <span className="text-xs text-muted-foreground">
                {model.costPerMinute} · {model.languages} · {model.speed} ·{" "}
                {model.quality}
              </span>
              {model.note ? (
                <span className="text-xs text-muted-foreground">
                  {model.note}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => {
              onSave(draft);
              onOpenChange(false);
            }}
          >
            {t("common.save")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ModelDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onSave: (value: string) => void;
}) {
  const t = useTranslations("agentConfig");
  const [draft, setDraft] = useState(value);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("modelDialog.title")}</DialogTitle>
          <DialogDescription>{t("modelDialog.description")}</DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto rounded-lg border border-foreground/10">
          {CHAT_MODELS.map((model) => (
            <button
              key={model.id}
              type="button"
              onClick={() => setDraft(model.id)}
              className={`flex w-full flex-col gap-1 border-b border-foreground/10 p-3 text-left last:border-b-0 ${draft === model.id ? "bg-primary/8" : ""}`}
            >
              <span className="flex items-center justify-between text-sm font-medium">
                {model.label}
                <span className="text-xs font-normal text-muted-foreground">
                  {model.provider}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {model.costPerMinute}
              </span>
              {model.note ? (
                <span className="text-xs text-amber-600">{model.note}</span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => {
              onSave(draft);
              onOpenChange(false);
            }}
          >
            {t("common.save")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function LanguageDialog({
  open,
  onOpenChange,
  languages,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  languages: readonly string[];
  onSave: (languages: string[]) => void;
}) {
  const t = useTranslations("agentConfig");
  const [draft, setDraft] = useState<string[]>([...languages]);
  const [query, setQuery] = useState("");
  const [multiselect, setMultiselect] = useState(languages.length > 1);
  const incompatibility = incompatibleLanguages(draft);
  const filtered = LANGUAGES.filter((entry) =>
    entry.toLowerCase().includes(query.trim().toLowerCase()),
  );

  function toggle(language: string) {
    setDraft((current) => {
      if (multiselect) {
        if (current.includes(language)) {
          return current.length === 1
            ? current
            : current.filter((item) => item !== language);
        }
        return [...current, language];
      }
      return [language];
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("languageDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("languageDialog.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={t("languageDialog.searchLabel")}
            placeholder={t("languageDialog.searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="max-w-48"
          />
          <Button
            size="sm"
            variant={multiselect ? "secondary" : "outline"}
            onClick={() => {
              setMultiselect((value) => !value);
              if (multiselect && draft.length > 1) setDraft([draft[0]]);
            }}
          >
            {multiselect
              ? t("languageDialog.multiselect")
              : t("languageDialog.singleSelect")}
          </Button>
        </div>
        {draft.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {draft.map((language, index) => (
              <Badge key={language} variant="secondary">
                {language}
                {index === 0 ? t("languageDialog.primary") : ""}
              </Badge>
            ))}
          </div>
        ) : null}
        {incompatibility ? (
          <p
            role="alert"
            className="rounded-lg bg-destructive/10 p-2 text-xs text-destructive"
          >
            {incompatibility}
          </p>
        ) : null}
        <div className="max-h-72 overflow-y-auto rounded-lg border border-foreground/10">
          {filtered.map((language) => {
            const checked = draft.includes(language);
            return (
              <button
                key={language}
                type="button"
                onClick={() => toggle(language)}
                className={`flex w-full items-center justify-between border-b border-foreground/10 px-3 py-2 text-left text-sm transition-colors duration-150 ease-out-expo outline-none last:border-b-0 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none ${checked ? "bg-primary/8" : ""}`}
              >
                {language}
                {SOLO_LANGUAGES.has(language) ? (
                  <span className="ml-2 text-xs text-muted-foreground">
                    {t("languageDialog.singleOnly")}
                  </span>
                ) : null}
                {checked ? <span aria-hidden>✓</span> : null}
              </button>
            );
          })}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={Boolean(incompatibility)}
            onClick={() => {
              onSave(draft);
              onOpenChange(false);
            }}
          >
            {t("languageDialog.saveLanguages")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
