"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@systemcraft/design-system/components";

type Notice = "generate" | "learn" | null;

const getSteps = (t: (key: string) => string) =>
  [
    {
      label: t("audit.step1"),
      hint: t("audit.step1Hint"),
    },
    {
      label: t("audit.step2"),
      hint: t("audit.step2Hint"),
    },
    {
      label: t("audit.step3"),
      hint: t("audit.step3Hint"),
    },
    {
      label: t("audit.step4"),
      hint: t("audit.step4Hint"),
    },
  ] as const;

const getFeatures = (t: (key: string) => string) =>
  [
    {
      title: t("audit.feature1"),
      copy: t("audit.feature1Copy"),
      empty: t("audit.feature1Empty"),
    },
    {
      title: t("audit.feature2"),
      copy: t("audit.feature2Copy"),
      empty: t("audit.feature2Empty"),
    },
    {
      title: t("audit.feature3"),
      copy: t("audit.feature3Copy"),
      empty: t("audit.feature3Empty"),
    },
  ] as const;

/** A faithful preview of GHL's audit panel; generation needs an external service. */
export function LocalMarketingAuditReport() {
  const t = useTranslations("reports");
  const STEPS = getSteps(t);
  const FEATURES = getFeatures(t);
  const [notice, setNotice] = useState<Notice>(null);

  return (
    <section className="flex flex-col gap-5" aria-label={t("audit.heading")}>
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.02em]">
          {t("audit.heading")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("audit.subtitle")}</p>
      </div>

      <div
        className="overflow-hidden rounded-xl border bg-card ring-1 ring-foreground/10"
        aria-label={t("audit.previewAria")}
      >
        <div className="flex items-center gap-1.5 border-b bg-muted/40 px-3 py-2">
          <span aria-hidden className="size-2 rounded-full bg-foreground/20" />
          <span aria-hidden className="size-2 rounded-full bg-foreground/20" />
          <span aria-hidden className="size-2 rounded-full bg-foreground/20" />
          <span className="ml-2 text-xs text-muted-foreground">
            {t("audit.previewLabel")}
          </span>
        </div>

        <div className="flex flex-col gap-5 p-5">
          <div className="max-w-2xl">
            <h3 className="text-xl font-semibold tracking-[-0.02em]">
              {t("audit.generateTitle")}
            </h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {t("audit.generateDescription")}
            </p>
          </div>

          <ol className="grid gap-2 sm:grid-cols-2">
            {STEPS.map((step, index) => (
              <li
                key={step.label}
                className="flex items-start gap-3 rounded-lg border p-3"
              >
                <span
                  aria-hidden
                  className="mt-px grid size-5 shrink-0 place-items-center rounded-md text-[11px] font-medium text-muted-foreground tabular-nums ring-1 ring-foreground/20 ring-inset"
                >
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium">{step.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {step.hint}
                  </span>
                </span>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="bg-brand text-brand-foreground hover:bg-brand/90"
              onClick={() => setNotice("generate")}
            >
              {t("audit.generateNow")}
            </Button>
            <Button variant="outline" onClick={() => setNotice("learn")}>
              {t("audit.learnMore")}
            </Button>
          </div>

          {notice ? (
            <p
              role="status"
              className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
            >
              {notice === "generate"
                ? t("audit.generateNotice")
                : t("audit.learnNotice")}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {FEATURES.map((feature) => (
          <Card key={feature.title}>
            <CardHeader>
              <CardTitle>{feature.title}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">{feature.copy}</p>
              <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border/70 text-xs text-muted-foreground">
                {feature.title === t("audit.feature2") ? (
                  <div className="flex flex-col items-center gap-2" aria-hidden>
                    <div className="grid grid-cols-8 gap-1">
                      {Array.from({ length: 32 }, (_, index) => (
                        <span
                          key={index}
                          className="size-2.5 rounded-[2px] bg-muted"
                        />
                      ))}
                    </div>
                    <span>{feature.empty}</span>
                  </div>
                ) : (
                  <span>{feature.empty}</span>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}

export default LocalMarketingAuditReport;
