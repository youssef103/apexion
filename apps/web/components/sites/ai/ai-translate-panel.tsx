"use client";

import {
  Button,
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { CircleAlertIcon, LanguagesIcon, Loader2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { client } from "@/lib/orpc/client";
import type { BuilderApi } from "../page-builder";
import { PAGE_LANGUAGES } from "../page-language";
import { describeAiError, type AiErrorInfo } from "./ai-logic";
import { AiUsageMeter } from "./ai-ui";
import {
  applyTranslations,
  applyTranslationsToDocument,
  assembleTranslations,
  collectTranslatable,
  createTranslatePlan,
  runTranslatePlan,
  translateItemCount,
  type TranslateBatch,
  type TranslateItem,
} from "./translate-logic";
import { useAiErrorText, useInvalidateAiUsage } from "./use-ai-action";

type Phase =
  | { kind: "idle" }
  | { kind: "empty"; tooLong: number }
  | { kind: "running"; done: number; total: number }
  | {
      kind: "failed";
      info: AiErrorInfo;
      message: string;
      done: number;
      total: number;
      /** The items and plan being translated, kept so a retry resumes where it stopped. */
      job: Job;
    }
  | { kind: "ready"; job: Job; texts: string[] }
  | { kind: "applied"; applied: number; skipped: number }
  | { kind: "pageChanged" };

type Job = {
  pageId: string;
  target: string;
  items: TranslateItem[];
  plan: TranslateBatch[];
  tooLong: number;
};

function defaultTarget(locale: string): string {
  return (
    PAGE_LANGUAGES.find((language) => language.tag !== locale)?.tag ?? "en"
  );
}

/**
 * Translate the open page. Texts are collected with a path each, sent in batches
 * within the backend limits, and shown as a before/after list. Nothing touches
 * the page until Apply, which commits every change with one `updatePage`. If any
 * batch fails nothing is applied; a retry only redoes the failed batch.
 */
export function AiTranslatePanel({ api }: { api: BuilderApi }) {
  const t = useTranslations("sites");
  const locale = useLocale();
  const ids = useId();
  const errorText = useAiErrorText();
  const invalidateUsage = useInvalidateAiUsage();
  const [target, setTarget] = useState(() => defaultTarget(locale));
  const [includeNames, setIncludeNames] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const run = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  const languages = useMemo(
    () =>
      Object.fromEntries(
        PAGE_LANGUAGES.map((language) => [language.tag, language.label]),
      ),
    [],
  );

  // Moving to the review list is announced by the status region and focus follows it.
  const readyKey = phase.kind === "ready" ? phase.job.pageId : null;
  useEffect(() => {
    if (readyKey) listRef.current?.focus();
  }, [readyKey]);

  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  const translate = useCallback(
    async (job: Job) => {
      run.current += 1;
      const mine = run.current;
      const total = job.plan.length;
      setPhase({
        kind: "running",
        done: job.plan.filter((batch) => batch.result).length,
        total,
      });
      const outcome = await runTranslatePlan(
        job.plan,
        async ({ requestId, texts }) => {
          const answer = await client.sites.aiTranslate({
            requestId,
            texts,
            targetLocale: job.target,
          });
          return answer.texts;
        },
        {
          isCancelled: () => mine !== run.current,
          onProgress: (done, count) => {
            if (mine === run.current)
              setPhase({ kind: "running", done, total: count });
          },
        },
      );
      if (mine !== run.current) return;
      void invalidateUsage();
      const next: Job = { ...job, plan: outcome.batches };
      if (outcome.ok) {
        const texts = assembleTranslations(outcome.batches, job.items.length);
        if (texts) {
          setPhase({ kind: "ready", job: next, texts });
          return;
        }
      }
      const info = describeAiError(
        outcome.ok ? { code: "SITE_AI_FAILED" } : outcome.error,
      );
      setPhase({
        kind: "failed",
        info,
        message: errorText(info),
        done: outcome.batches.filter((batch) => batch.result).length,
        total,
        job: next,
      });
    },
    [errorText, invalidateUsage],
  );

  const start = () => {
    const page = api.getPage();
    if (!page) return;
    const collected = collectTranslatable(page, {
      includeSectionNames: includeNames,
    });
    if (collected.items.length === 0) {
      setPhase({ kind: "empty", tooLong: collected.tooLong });
      return;
    }
    void translate({
      pageId: page.id,
      target,
      items: collected.items,
      plan: createTranslatePlan(collected.items.map((item) => item.text)),
      tooLong: collected.tooLong,
    });
  };

  const cancel = () => {
    run.current += 1;
    setPhase({ kind: "idle" });
  };

  const apply = (job: Job, texts: string[]) => {
    const current = api.getPage();
    if (!current || current.id !== job.pageId) {
      setPhase({ kind: "pageChanged" });
      return;
    }
    const preview = applyTranslations(current, job.items, texts);
    api.updateDocument(
      (document) =>
        applyTranslationsToDocument(
          document,
          job.pageId,
          job.items,
          texts,
          job.target,
        ),
      { forceBoundary: true },
    );
    setPhase({
      kind: "applied",
      applied: preview.applied,
      skipped: preview.skipped,
    });
  };

  const busy = phase.kind === "running";
  const count =
    phase.kind === "ready" ? translateItemCount(phase.job.items) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          <LanguagesIcon className="size-4 text-muted-foreground" aria-hidden />
          {t("ai.translate.title")}
        </h3>
        <p className="text-xs text-muted-foreground">
          {t("ai.translate.description")} {t("ai.translate.mergeKept")}
        </p>
      </div>

      {phase.kind === "ready" && count ? (
        <div className="flex flex-col gap-2">
          <div
            ref={listRef}
            tabIndex={-1}
            role="region"
            aria-label={t("ai.translate.previewLabel")}
            className="flex max-h-80 flex-col gap-2 overflow-auto rounded-lg border p-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <p className="text-xs text-muted-foreground">
              {t("ai.translate.previewSummary", {
                count: count.items,
                language: languages[phase.job.target] ?? phase.job.target,
              })}
            </p>
            <ul className="flex flex-col divide-y">
              {phase.job.items.map((item, index) => (
                <li
                  key={index}
                  className="flex flex-col gap-0.5 py-1.5 text-xs first:pt-0"
                >
                  <span
                    dir="auto"
                    className="text-muted-foreground line-through decoration-muted-foreground/40"
                  >
                    {item.text}
                  </span>
                  <span
                    dir="auto"
                    lang={phase.job.target}
                    className="text-sm whitespace-pre-wrap"
                  >
                    {phase.texts[index]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {phase.job.tooLong > 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("ai.translate.tooLong", { count: phase.job.tooLong })}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => apply(phase.job, phase.texts)}
            >
              {t("ai.translate.apply")}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={cancel}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor={`${ids}-target`}>
              {t("ai.translate.target")}
            </FieldLabel>
            <Select
              items={languages}
              value={target}
              disabled={busy}
              onValueChange={(next) => setTarget(next ?? target)}
            >
              <SelectTrigger id={`${ids}-target`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_LANGUAGES.map((language) => (
                  <SelectItem key={language.tag} value={language.tag}>
                    {language.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={includeNames}
              disabled={busy}
              onChange={(event) => setIncludeNames(event.target.checked)}
            />
            <span>{t("ai.translate.includeSectionNames")}</span>
          </label>
          <AiUsageMeter />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={start}>
              <LanguagesIcon aria-hidden />
              {t("ai.translate.run")}
            </Button>
            {busy ? (
              <Button type="button" size="sm" variant="ghost" onClick={cancel}>
                {t("common.cancel")}
              </Button>
            ) : null}
          </div>
        </div>
      )}

      <div
        role="status"
        aria-live="polite"
        className="text-xs text-muted-foreground"
      >
        {phase.kind === "running" ? (
          <span className="inline-flex items-center gap-2">
            <Loader2Icon
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden
            />
            {t("ai.translate.progress", {
              done: phase.done,
              total: phase.total,
            })}
          </span>
        ) : null}
        {phase.kind === "ready" ? t("ai.translate.ready") : null}
        {phase.kind === "applied"
          ? t("ai.translate.applied", {
              count: phase.applied,
              skipped: phase.skipped,
            })
          : null}
        {phase.kind === "empty" ? t("ai.translate.empty") : null}
      </div>

      {phase.kind === "failed" ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-sm text-destructive"
        >
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
            <p>{phase.message}</p>
            <p className="text-xs">
              {t("ai.translate.failedNote", {
                done: phase.done,
                total: phase.total,
              })}
            </p>
            {phase.info.retryable ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void translate(phase.job)}
              >
                {t("ai.actions.retry")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {phase.kind === "pageChanged" ? (
        <p role="alert" className="text-sm text-destructive">
          {t("ai.translate.pageChanged")}
        </p>
      ) : null}
    </div>
  );
}
