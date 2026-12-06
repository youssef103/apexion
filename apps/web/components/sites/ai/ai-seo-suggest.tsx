"use client";

import { Button } from "@systemcraft/design-system/components";
import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import {
  SITE_AI_LIMITS,
  type AiSeoInput,
  type AiSeoResult,
  type SitePage,
} from "@systemcraft/shared";
import { client } from "@/lib/orpc/client";
import type { BuilderPage } from "../page-builder-blocks";
import { clampSeoSuggestion } from "./ai-logic";
import { useSiteAiEnabled } from "./ai-extensions";
import { AiActionStatus } from "./ai-ui";
import { pageVisibleText, seoLocale } from "./page-text";
import { useAiAction } from "./use-ai-action";

type SeoInput = Omit<AiSeoInput, "requestId">;

/**
 * "Suggest with AI" for a page's title and description. The answer is shown as
 * a suggestion; nothing is written until the person presses "Use suggestion",
 * which applies both fields in one change. Renders nothing when `siteAi` is off.
 */
export function AiSeoSuggest({
  page,
  siteName,
  language,
  onApply,
}: {
  page: SitePage;
  siteName?: string;
  /** The page language from the global styles, when set. */
  language?: string;
  onApply: (seo: { title: string; description: string }) => void;
}) {
  const t = useTranslations("sites");
  const enabled = useSiteAiEnabled();
  const resultRef = useRef<HTMLDivElement>(null);
  const { state, start, retry, reset } = useAiAction<SeoInput, AiSeoResult>(
    (input) => client.sites.aiSeo(input),
  );
  if (!enabled) return null;

  const pending = state.status === "pending";
  const suggestion =
    state.status === "success" ? clampSeoSuggestion(state.data) : null;
  // A model answer with no title or description has nothing to offer.
  const usable =
    suggestion !== null && (suggestion.title || suggestion.description);

  const buildInput = (): SeoInput => {
    const content = pageVisibleText(
      page as BuilderPage,
      SITE_AI_LIMITS.seoContent,
    );
    return {
      content: content || page.name,
      pageName: page.name.slice(0, SITE_AI_LIMITS.contextField),
      ...(siteName
        ? { siteName: siteName.slice(0, SITE_AI_LIMITS.contextField) }
        : {}),
      locale: seoLocale(content, language),
    };
  };

  const run = () => {
    const input = buildInput();
    void start(input).then(() =>
      window.setTimeout(() => resultRef.current?.focus(), 0),
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={run}
        >
          <SparklesIcon aria-hidden />
          {pending ? t("ai.seo.suggesting") : t("ai.seo.suggest")}
        </Button>
      </div>
      <AiActionStatus
        state={state}
        pendingLabel={t("ai.seo.suggesting")}
        onRetry={() => void retry(buildInput())}
      />
      {state.status === "success" && !usable ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("ai.seo.empty")}
        </p>
      ) : null}
      {usable && suggestion ? (
        <div
          ref={resultRef}
          tabIndex={-1}
          role="group"
          aria-label={t("ai.seo.suggestionLabel")}
          className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3 outline-none"
        >
          <p className="text-xs font-medium text-muted-foreground">
            {t("ai.seo.suggestionLabel")}
          </p>
          <div dir="auto">
            <p className="text-sm font-medium">
              {suggestion.title || t("seo.untitled")}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("seo.counter", {
                length: suggestion.title.length,
                max: SITE_AI_LIMITS.seoTitle,
              })}
            </p>
          </div>
          <div dir="auto">
            <p className="text-sm">
              {suggestion.description || t("seo.noDescription")}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("seo.counter", {
                length: suggestion.description.length,
                max: SITE_AI_LIMITS.seoDescription,
              })}
            </p>
          </div>
          <div role="status" aria-live="polite" className="sr-only">
            {t("ai.seo.ready")}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onApply(suggestion);
                reset();
              }}
            >
              {t("ai.seo.use")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={run}
            >
              {t("ai.actions.regenerate")}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={reset}>
              {t("ai.actions.discard")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
