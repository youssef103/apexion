"use client";

import {
  Button,
  Field,
  FieldDescription,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { SparklesIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  AiGenerateSectionInput,
  AiGenerateSectionResult,
} from "@systemcraft/shared";
import { client } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import { MergeTextarea, useMergeCatalog } from "@/components/ui/merge-fields";
import type { BuilderSection } from "../page-builder-blocks";
import { PAGE_LANGUAGES } from "../page-language";
import {
  PROMPT_MAX,
  clampContextField,
  promptState,
  type SiteAiTone,
} from "./ai-logic";
import { AiSectionPreview } from "./ai-section-preview";
import { AiActionStatus, AiToneSelect, AiUsageMeter } from "./ai-ui";
import { useAiAction } from "./use-ai-action";

export type AiGenerateContext = {
  siteName?: string;
  pageName?: string;
  siteKind?: string;
  /** Existing page copy; sent only when the person leaves "match this page" on. */
  pageText?: string;
};

type GenerateInput = Omit<AiGenerateSectionInput, "requestId">;

/** Languages offered for generated copy: the page languages plus the editor's own. */
function useContentLanguages(): { tag: string; label: string }[] {
  const locale = useLocale();
  return useMemo(() => {
    const known = PAGE_LANGUAGES.some((language) => language.tag === locale);
    return known
      ? [...PAGE_LANGUAGES]
      : [{ tag: locale, label: locale }, ...PAGE_LANGUAGES];
  }, [locale]);
}

/**
 * Prompt, tone and context in; a previewed section out. Used inside the
 * "Generate with AI" dialog and the AI create dialog. The parent decides what
 * "accept" does. Regenerate always sends a new request id; "Try again" after a
 * failure reuses it (see `useAiAction`).
 */
export function AiGenerateFlow({
  getContext,
  acceptLabel,
  accepting,
  onAccept,
  onDiscard,
  discardLabel,
  intro,
}: {
  /** Read when the person presses Generate, never during render. */
  getContext: () => AiGenerateContext;
  acceptLabel: string;
  accepting?: boolean;
  onAccept: (section: BuilderSection) => void;
  onDiscard: () => void;
  discardLabel?: string;
  intro?: string;
}) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const languages = useContentLanguages();
  const ids = useId();
  const [prompt, setPrompt] = useState("");
  const [tone, setTone] = useState<SiteAiTone | undefined>(undefined);
  const [language, setLanguage] = useState(locale);
  const [matchPage, setMatchPage] = useState(true);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const mergeCatalog = useMergeCatalog();
  const previewRef = useRef<HTMLDivElement>(null);
  const lastInput = useRef<GenerateInput | null>(null);

  const { state, start, retry, reset } = useAiAction<
    GenerateInput,
    AiGenerateSectionResult
  >((input) => client.sites.aiGenerateSection(input));
  const promptStatus = promptState(prompt);
  const pending = state.status === "pending";
  const section = state.status === "success" ? state.data.section : null;

  // Focus follows the step: the preview when it arrives, the prompt when editing again.
  useEffect(() => {
    if (section) previewRef.current?.focus();
  }, [section]);

  const buildInput = (): GenerateInput => {
    const context = getContext();
    const siteName = clampContextField(context.siteName);
    const pageName = clampContextField(context.pageName);
    const siteKind = clampContextField(context.siteKind);
    const pageText = matchPage ? context.pageText?.slice(0, 2000) : undefined;
    const hasContext = siteName || pageName || siteKind || pageText;
    // Standard fields first, so the limit never cuts them off.
    const mergeTokens = mergeCatalog.groups
      .flatMap((group) => group.items.map((item) => item.token))
      .slice(0, 60);
    return {
      prompt: prompt.trim(),
      locale: language,
      mergeTokens,
      ...(tone ? { tone } : {}),
      ...(hasContext
        ? {
            context: {
              ...(siteName ? { siteName } : {}),
              ...(pageName ? { pageName } : {}),
              ...(siteKind ? { siteKind } : {}),
              ...(pageText ? { pageText } : {}),
            },
          }
        : {}),
    };
  };

  const generate = () => {
    if (promptStatus !== "ok" || pending) return;
    const input = buildInput();
    lastInput.current = input;
    void start(input);
  };

  const regenerate = () => {
    if (pending) return;
    // A new action: new request id, same inputs.
    void start(lastInput.current ?? buildInput());
  };

  const editPrompt = () => {
    reset();
    window.setTimeout(() => promptRef.current?.focus(), 0);
  };

  const counter = prompt.trim().length;
  return (
    <div className="flex flex-col gap-4">
      {intro ? <p className="text-sm text-muted-foreground">{intro}</p> : null}
      {section ? (
        <div className="flex flex-col gap-3">
          <div ref={previewRef} tabIndex={-1} className="outline-none">
            <h3 className="text-sm font-medium">{t("ai.preview.title")}</h3>
            <p className="text-xs text-muted-foreground">
              {t("ai.preview.hint")}
            </p>
          </div>
          <AiSectionPreview section={section as BuilderSection} />
          <div role="status" aria-live="polite" className="sr-only">
            {t("ai.preview.ready")}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={accepting}
              onClick={() => onAccept(section as BuilderSection)}
            >
              {acceptLabel}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={accepting || pending}
              onClick={regenerate}
            >
              {t("ai.actions.regenerate")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={accepting}
              onClick={editPrompt}
            >
              {t("ai.generate.editPrompt")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={accepting}
              onClick={onDiscard}
            >
              {discardLabel ?? t("ai.actions.discard")}
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            generate();
          }}
        >
          <Field>
            <FieldLabel htmlFor={`${ids}-prompt`}>
              {t("ai.generate.promptLabel")}
            </FieldLabel>
            <MergeTextarea
              id={`${ids}-prompt`}
              inputRef={promptRef}
              autoFocus
              rows={4}
              value={prompt}
              maxLength={PROMPT_MAX + 200}
              placeholder={t("ai.generate.promptPlaceholder")}
              aria-describedby={`${ids}-prompt-help`}
              aria-invalid={promptStatus === "long" || undefined}
              onValueChange={setPrompt}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  generate();
                }
              }}
            />
            <p
              id={`${ids}-prompt-help`}
              className={cn(
                "text-xs tabular-nums",
                promptStatus === "long"
                  ? "text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {t("ai.generate.counter", { length: counter, max: PROMPT_MAX })}
              {promptStatus === "short"
                ? ` · ${t("ai.generate.tooShort")}`
                : null}
              {promptStatus === "long"
                ? ` · ${t("ai.generate.tooLong")}`
                : null}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("ai.generate.mergeHint", {
                example: "{{contact.first_name}}",
              })}
            </p>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${ids}-tone`}>
                {t("ai.tone.label")}
              </FieldLabel>
              <AiToneSelect
                id={`${ids}-tone`}
                value={tone}
                onChange={setTone}
                disabled={pending}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${ids}-language`}>
                {t("ai.generate.language")}
              </FieldLabel>
              <Select
                items={Object.fromEntries(
                  languages.map((item) => [item.tag, item.label]),
                )}
                value={language}
                disabled={pending}
                onValueChange={(next) => setLanguage(next ?? locale)}
              >
                <SelectTrigger id={`${ids}-language`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {languages.map((item) => (
                    <SelectItem key={item.tag} value={item.tag}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={matchPage}
                disabled={pending}
                onChange={(event) => setMatchPage(event.target.checked)}
              />
              <span>{t("ai.generate.matchPage")}</span>
            </label>
            <FieldDescription>{t("ai.generate.contextHint")}</FieldDescription>
          </Field>
          <AiUsageMeter />
          <AiActionStatus
            state={state}
            pendingLabel={t("ai.generate.generating")}
            onRetry={() => void retry()}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={promptStatus !== "ok" || pending}>
              <SparklesIcon aria-hidden />
              {pending ? t("ai.generate.generating") : t("ai.generate.run")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={onDiscard}
            >
              {discardLabel ?? t("common.cancel")}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
