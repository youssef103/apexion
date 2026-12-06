"use client";

import {
  Badge,
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@systemcraft/design-system/components";
import { ArrowUpRightIcon, CircleCheckIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { SiteDocument, SiteKind } from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import {
  sitesPressClass,
  useSiteAreaLabel,
  useSiteAreaSingular,
} from "../sites-ui";
import { blocksOfPage, pagesOf, type PageDocument } from "./document-helpers";
import { buildPublishChecklist } from "./publish-checklist";
import { SeoPanel } from "./seo-panel";

/** Funnel and website landing view: the step list plus what still needs attention. */
export function PageOverview({
  area,
  document,
  basePath,
  publishable,
  onOpenStep,
  onAddStep,
  onChange,
  onReview,
}: {
  area: SiteKind;
  document: PageDocument;
  basePath: string;
  publishable: boolean;
  onOpenStep: (id: string) => void;
  onAddStep: () => void;
  onChange: (next: SiteDocument) => void;
  onReview: () => void;
}) {
  const t = useTranslations("sites");
  const areaLabel = useSiteAreaLabel(area);
  const areaSingular = useSiteAreaSingular(area);
  const [tab, setTab] = useState<"steps" | "seo">("steps");
  const pages = pagesOf(document);
  const checklist = useMemo(() => buildPublishChecklist(document), [document]);
  const perPage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const issue of checklist.issues) {
      const id = issue.target?.id;
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [checklist]);
  const tabs = [
    ["steps", t("detail.steps")],
    ["seo", t("detail.seo")],
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <nav
        aria-label={t("detail.viewsLabel", { name: areaLabel })}
        className="flex flex-wrap gap-1 border-b"
      >
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            aria-current={tab === value ? "page" : undefined}
            className={cn(
              sitesPressClass,
              "border-b-2 px-3 pb-2.5 text-sm font-medium",
              tab === value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "steps" ? (
        <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="h-fit p-4">
            <h2 className="px-1 text-sm font-medium">
              {t("detail.areaSteps", { name: areaLabel })}
              <span className="ms-2 text-muted-foreground tabular-nums">
                {pages.length}
              </span>
            </h2>
            <Button
              variant="secondary"
              className="mt-3 w-full"
              onClick={onAddStep}
            >
              <PlusIcon className="size-4" />{" "}
              {t("detail.addStep", { name: areaSingular })}
            </Button>
            <ol className="mt-3 space-y-1">
              {pages.map((page, index) => {
                const attention = perPage.get(page.id) ?? 0;
                return (
                  <li key={page.id}>
                    <button
                      type="button"
                      onClick={() => onOpenStep(page.id)}
                      className={cn(
                        sitesPressClass,
                        "flex w-full items-center gap-2 rounded-md px-3 py-2 text-start text-sm hover:bg-muted",
                      )}
                    >
                      <span className="w-5 shrink-0 text-muted-foreground tabular-nums">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {page.name}
                      </span>
                      {attention > 0 ? (
                        <Badge variant="secondary">
                          {t("detail.needsAttention", { count: attention })}
                        </Badge>
                      ) : null}
                      <ArrowUpRightIcon
                        className="size-3.5 shrink-0 text-muted-foreground rtl:-scale-x-100"
                        aria-hidden
                      />
                    </button>
                  </li>
                );
              })}
            </ol>
          </Card>
          <Card className="p-5">
            {pages.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t("detail.addFirstStepTitle")}</EmptyTitle>
                  <EmptyDescription>{t("detail.addFirstStep")}</EmptyDescription>
                </EmptyHeader>
                <Button onClick={onAddStep}>
                  <PlusIcon className="size-4" />{" "}
                  {t("detail.addStep", { name: areaSingular })}
                </Button>
              </Empty>
            ) : (
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="text-lg font-semibold">
                    {t("detail.overviewTitle")}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("detail.selectStep")}
                  </p>
                </div>
                <dl className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">
                      {t("detail.statSteps")}
                    </dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">
                      {pages.length}
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">
                      {t("detail.statElements")}
                    </dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">
                      {pages.reduce(
                        (sum, page) => sum + blocksOfPage(page).length,
                        0,
                      )}
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-xs text-muted-foreground">
                      {t("detail.statIssues")}
                    </dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">
                      {checklist.issues.length}
                    </dd>
                  </div>
                </dl>
                {publishable ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/50 p-3 text-sm">
                    <p className="flex items-center gap-2">
                      {checklist.issues.length === 0 ? (
                        <>
                          <CircleCheckIcon
                            className="size-4 text-brand"
                            aria-hidden
                          />
                          {t("editor.checklist.allClear")}
                        </>
                      ) : (
                        t("detail.reviewSummary", {
                          blockers: checklist.blockers.length,
                          warnings: checklist.warnings.length,
                        })
                      )}
                    </p>
                    <Button size="sm" variant="outline" onClick={onReview}>
                      {t("detail.reviewAndPublish")}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <SeoPanel document={document} basePath={basePath} onChange={onChange} />
      )}
    </div>
  );
}
