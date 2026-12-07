"use client";

import {
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Field,
  FieldDescription,
  FieldLabel,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useId, useMemo } from "react";
import type { SiteDocument, SitePage } from "@systemcraft/shared";
import {
  MergeInput,
  MergeTextarea,
  useMergeCatalog,
} from "@/components/ui/merge-fields";
import { createSiteMerger, type SiteMerger } from "@/lib/sites/merge-publish";
import { cn } from "@/lib/utils";
import { AiSeoSuggest } from "../ai/ai-seo-suggest";
import { isValidSlug } from "../blog-editor-logic";
import { PAGE_LANGUAGE_KEY, storedPageLanguage } from "../page-language";
import { DraftInput } from "./draft-input";
import {
  pagesOf,
  setPageSeo,
  withPages,
  type PageDocument,
} from "./document-helpers";
import {
  SEO_DESCRIPTION_RECOMMENDED,
  SEO_TITLE_RECOMMENDED,
  seoCoverage,
  seoDescriptionState,
  seoTitleState,
  serpPreview,
  type SeoLengthState,
} from "./seo-helpers";

function Counter({
  length,
  max,
  state,
  id,
}: {
  length: number;
  max: number;
  state: SeoLengthState;
  id: string;
}) {
  const t = useTranslations("sites");
  return (
    <p
      id={id}
      className={cn(
        "text-xs tabular-nums",
        state === "long" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {t("seo.counter", { length, max })}
      {state === "long" ? ` · ${t("seo.tooLong")}` : null}
      {state === "short" ? ` · ${t("seo.tooShort")}` : null}
    </p>
  );
}

function PageSeo({
  page,
  pages,
  basePath,
  language,
  merger,
  onSeo,
  onSlug,
}: {
  page: SitePage;
  pages: SitePage[];
  basePath: string;
  language?: string;
  /** Resolves merge fields the way the published page does (visitor view). */
  merger: SiteMerger;
  onSeo: (patch: Partial<SitePage["seo"]>) => void;
  onSlug: (slug: string) => void;
}) {
  const t = useTranslations("sites");
  const ids = useId();
  // Search engines see the published text: custom values filled in, contact fields as fallbacks.
  const title = merger.text(page.seo.title);
  const description = merger.text(page.seo.description);
  const titleState = seoTitleState(title);
  const descState = seoDescriptionState(description);
  const preview = serpPreview({
    title,
    fallbackTitle: page.name,
    description,
  });
  const slugTaken = (slug: string) =>
    pages.some((other) => other.id !== page.id && other.slug === slug);
  return (
    <li className="rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">{page.name}</h3>
        <p dir="ltr" className="truncate text-xs text-muted-foreground">
          {basePath}/{page.slug}
        </p>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor={`${ids}-title`}>
              {t("seo.pageTitle")}
            </FieldLabel>
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <MergeInput
                  id={`${ids}-title`}
                  value={page.seo.title}
                  maxLength={160}
                  placeholder={page.name}
                  aria-describedby={`${ids}-title-count`}
                  onValueChange={(next) => onSeo({ title: next })}
                />
              </div>
              {!page.seo.title.trim() ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onSeo({ title: page.name.slice(0, 160) })}
                >
                  {t("seo.useName")}
                </Button>
              ) : null}
            </div>
            <Counter
              id={`${ids}-title-count`}
              length={title.trim().length}
              max={SEO_TITLE_RECOMMENDED}
              state={titleState}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${ids}-desc`}>
              {t("common.description")}
            </FieldLabel>
            <MergeTextarea
              id={`${ids}-desc`}
              value={page.seo.description}
              maxLength={320}
              rows={3}
              aria-describedby={`${ids}-desc-count`}
              onValueChange={(next) => onSeo({ description: next })}
            />
            <Counter
              id={`${ids}-desc-count`}
              length={description.trim().length}
              max={SEO_DESCRIPTION_RECOMMENDED}
              state={descState}
            />
          </Field>
          <AiSeoSuggest
            page={page}
            language={language}
            onApply={(suggestion) => onSeo(suggestion)}
          />
          <Field>
            <FieldLabel htmlFor={`${ids}-slug`}>{t("seo.pageSlug")}</FieldLabel>
            <DraftInput
              id={`${ids}-slug`}
              dir="ltr"
              value={page.slug}
              maxLength={120}
              isValid={(text) => isValidSlug(text) && !slugTaken(text)}
              onCommit={onSlug}
            />
            <FieldDescription>{t("seo.slugHint")}</FieldDescription>
          </Field>
        </div>
        <div className="flex flex-col gap-1.5" aria-hidden={false}>
          <p className="text-xs font-medium text-muted-foreground">
            {t("seo.preview")}
          </p>
          <div className="rounded-lg bg-muted/50 p-3" dir="auto">
            <p className="truncate text-xs text-muted-foreground" dir="ltr">
              {basePath}/{page.slug}
            </p>
            <p className="mt-0.5 text-base leading-snug font-medium text-primary">
              {preview.title || t("seo.untitled")}
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {preview.description || t("seo.noDescription")}
            </p>
          </div>
        </div>
      </div>
    </li>
  );
}

/** Per-page title, description and address with a live search-result preview. */
export function SeoPanel({
  document,
  onChange,
  basePath,
}: {
  document: PageDocument;
  onChange: (next: SiteDocument) => void;
  basePath: string;
}) {
  const t = useTranslations("sites");
  const pages = pagesOf(document);
  const coverage = seoCoverage(pages);
  const language = storedPageLanguage(document.settings[PAGE_LANGUAGE_KEY]);
  const catalog = useMergeCatalog();
  const merger = useMemo(
    () => createSiteMerger({ customValues: catalog.customValues }),
    [catalog.customValues],
  );
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t("seo.title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("seo.description")}
      </p>
      {pages.length === 0 ? (
        <Empty className="mt-4 border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("seo.noPages")}</EmptyTitle>
            <EmptyDescription>{t("seo.noPagesHint")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <p className="mt-3 text-xs text-muted-foreground tabular-nums">
            {t("seo.coverage", {
              titles: coverage.withTitle,
              descriptions: coverage.withDescription,
              total: coverage.total,
            })}
          </p>
          <ul className="mt-4 space-y-3">
            {pages.map((page) => (
              <PageSeo
                key={page.id}
                page={page}
                pages={pages}
                basePath={basePath}
                language={language}
                merger={merger}
                onSeo={(patch) =>
                  onChange(setPageSeo(document, page.id, patch))
                }
                onSlug={(slug) =>
                  onChange(
                    withPages(
                      document,
                      pages.map((item) =>
                        item.id === page.id ? { ...item, slug } : item,
                      ),
                    ),
                  )
                }
              />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
