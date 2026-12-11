"use client";

import { AlertTriangleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { hasStepInfo, type StepInfo } from "@/features/workflows/lib/step-info";

/** What a step card says about the last week: runs, failures, and checks. */
export function StepInfoLine({
  info,
  className,
}: {
  info: StepInfo | undefined;
  className?: string;
}) {
  const t = useTranslations("workflows.stepInfo");
  if (!hasStepInfo(info)) return null;
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-[10px] text-muted-foreground",
        className,
      )}
    >
      {info.issue ? (
        <span
          role="img"
          aria-label={
            info.issue === "error" ? t("issueError") : t("issueWarning")
          }
          title={info.issue === "error" ? t("issueError") : t("issueWarning")}
          className={cn(
            "flex shrink-0",
            info.issue === "error"
              ? "text-destructive"
              : "text-amber-600 dark:text-amber-400",
          )}
        >
          <AlertTriangleIcon className="size-3" />
        </span>
      ) : null}
      {info.ran > 0 ? (
        <span title={t("last7Days")}>{t("ran", { count: info.ran })}</span>
      ) : null}
      {info.failed > 0 ? (
        <span className="font-medium text-destructive" title={t("last7Days")}>
          {t("failed", { count: info.failed })}
        </span>
      ) : null}
    </span>
  );
}
