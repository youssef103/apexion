"use client";

import { Button } from "@systemcraft/design-system/components";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { BLOCK_META } from "./email-block-meta";
import type { EmailCheck } from "./email-checks";

export function EmailChecksPanel({
  checks,
  onGoToBlock,
  onGeneratePlainText,
}: {
  checks: EmailCheck[];
  onGoToBlock: (blockId: string) => void;
  /** Offered as the one-click fix for the missing plain text warning. */
  onGeneratePlainText?: () => void;
}) {
  const t = useTranslations("marketing");
  const errors = checks.filter((check) => check.severity === "error").length;
  const warnings = checks.length - errors;

  return (
    <section
      aria-label={t("emails.builder.checksTitle")}
      className="rounded-xl border bg-card"
    >
      <div className="flex items-center justify-between gap-2 border-b p-2.5">
        <h3 className="text-sm font-medium">
          {t("emails.builder.checksTitle")}
        </h3>
        {/* Polite live region: the summary updates while the author edits. */}
        <p role="status" className="text-xs text-muted-foreground tabular-nums">
          {checks.length === 0
            ? t("emails.builder.checksPass")
            : t("emails.builder.checksSummary", { errors, warnings })}
        </p>
      </div>
      {checks.length === 0 ? (
        <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
          <CircleCheckIcon className="size-4 text-emerald-600" aria-hidden />
          {t("emails.builder.checksPassHint")}
        </p>
      ) : (
        <ul className="flex max-h-64 flex-col divide-y overflow-y-auto">
          {checks.map((check, index) => {
            const Icon =
              check.severity === "error" ? CircleAlertIcon : TriangleAlertIcon;
            const blockName = check.blockType
              ? t(`emails.${BLOCK_META.get(check.blockType)!.labelKey}`)
              : "";
            return (
              <li
                key={`${check.code}-${check.blockId ?? "doc"}-${index}`}
                className="flex items-start gap-2 p-3"
              >
                <Icon
                  className={
                    check.severity === "error"
                      ? "mt-0.5 size-4 shrink-0 text-destructive"
                      : "mt-0.5 size-4 shrink-0 text-amber-600"
                  }
                  aria-label={t(`emails.builder.severity.${check.severity}`)}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {t(`emails.builder.checks.${check.code}.title`, {
                      block: blockName,
                      ...check.params,
                    })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t(`emails.builder.checks.${check.code}.fix`, {
                      block: blockName,
                      ...check.params,
                    })}
                  </p>
                </div>
                {check.blockId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onGoToBlock(check.blockId!)}
                  >
                    {t("emails.builder.goToBlock")}
                  </Button>
                ) : check.code === "plainText" && onGeneratePlainText ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onGeneratePlainText}
                  >
                    {t("emails.builder.generatePlainText")}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
