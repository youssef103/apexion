"use client";

import { Button } from "@systemcraft/design-system/components";
import {
  AlertTriangleIcon,
  CheckIcon,
  CircleDotIcon,
  Loader2Icon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { SaveIndicator } from "./save-state";

/** One calm line that always says whether the work is safe. */
export function SaveStatus({
  indicator,
  savedAt,
  onRetry,
  className,
}: {
  indicator: SaveIndicator;
  savedAt: string;
  onRetry: () => void;
  className?: string;
}) {
  const t = useTranslations("sites");
  const format = useFormatter();
  const time = format.dateTime(new Date(savedAt), {
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center gap-1.5 text-xs whitespace-nowrap",
        indicator === "error" || indicator === "conflict"
          ? "text-destructive"
          : "text-muted-foreground",
        className,
      )}
    >
      {indicator === "saving" ? (
        <>
          <Loader2Icon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          {t("common.saving")}
        </>
      ) : indicator === "unsaved" ? (
        <>
          <CircleDotIcon className="size-3.5 text-primary" aria-hidden />
          {t("common.unsavedChanges")}
        </>
      ) : indicator === "conflict" ? (
        <>
          <AlertTriangleIcon className="size-3.5" aria-hidden />
          {t("editor.status.conflict")}
        </>
      ) : indicator === "error" ? (
        <>
          <AlertTriangleIcon className="size-3.5" aria-hidden />
          {t("editor.status.error")}
          <Button size="xs" variant="outline" onClick={onRetry}>
            {t("common.tryAgain")}
          </Button>
        </>
      ) : (
        <>
          <CheckIcon className="size-3.5" aria-hidden />
          <span suppressHydrationWarning>
            {t("editor.status.saved", { time })}
          </span>
        </>
      )}
    </div>
  );
}
