"use client";

import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { CircleAlertIcon, Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import {
  SITE_AI_TONES,
  isTone,
  usagePercent,
  type SiteAiTone,
} from "./ai-logic";
import {
  useAiResetDate,
  useAiUsage,
  type AiActionState,
} from "./use-ai-action";

const AUTO = "auto";

/** Tone choice with an "Automatic" entry meaning no tone is sent. */
export function AiToneSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id?: string;
  value: SiteAiTone | undefined;
  onChange: (tone: SiteAiTone | undefined) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("sites");
  const items = useMemo<Record<string, string>>(
    () => ({
      [AUTO]: t("ai.tone.auto"),
      ...Object.fromEntries(
        SITE_AI_TONES.map((tone) => [tone, t(`ai.tone.${tone}`)]),
      ),
    }),
    [t],
  );
  return (
    <Select
      items={items}
      value={value ?? AUTO}
      disabled={disabled}
      onValueChange={(next) => onChange(isTone(next) ? next : undefined)}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={AUTO}>{items[AUTO]}</SelectItem>
        {SITE_AI_TONES.map((tone) => (
          <SelectItem key={tone} value={tone}>
            {items[tone]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** "12 of 200 requests used this month" with a bar and the reset date. */
export function AiUsageMeter({ className }: { className?: string }) {
  const t = useTranslations("sites");
  const resetDate = useAiResetDate();
  const { data, isPending, isError } = useAiUsage();
  if (isError) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)}>
        {t("ai.usage.unavailable")}
      </p>
    );
  }
  if (isPending || !data) {
    return (
      <p
        className={cn("text-xs text-muted-foreground", className)}
        aria-busy="true"
      >
        {t("ai.usage.loading")}
      </p>
    );
  }
  const percent = usagePercent(data.used, data.limit);
  const exhausted = data.limit > 0 && data.used >= data.limit;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">{t("ai.usage.label")}</span>
        <span className="text-muted-foreground tabular-nums">
          {t("ai.usage.value", { used: data.used, limit: data.limit })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t("ai.usage.label")}
        aria-valuemin={0}
        aria-valuemax={Math.max(data.limit, 1)}
        aria-valuenow={Math.min(data.used, Math.max(data.limit, 1))}
        aria-valuetext={t("ai.usage.value", {
          used: data.used,
          limit: data.limit,
        })}
        className="h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full rounded-full",
            exhausted ? "bg-destructive" : "bg-primary",
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {exhausted
          ? t("ai.usage.exhausted")
          : t("ai.usage.resets", { date: resetDate(data.resetsAt) })}
      </p>
    </div>
  );
}

/**
 * The status line of an AI call. Pending text and errors are announced to
 * screen readers (`role="status"` / `role="alert"`); a retry button appears for
 * failures worth repeating.
 */
export function AiActionStatus<R>({
  state,
  pendingLabel,
  onRetry,
  className,
}: {
  state: AiActionState<R>;
  pendingLabel: string;
  onRetry: () => void;
  className?: string;
}) {
  const t = useTranslations("sites");
  return (
    <div className={className}>
      <div
        role="status"
        aria-live="polite"
        className="text-sm text-muted-foreground"
      >
        {state.status === "pending" ? (
          <span className="inline-flex items-center gap-2">
            <Loader2Icon
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden
            />
            {pendingLabel}
          </span>
        ) : null}
      </div>
      {state.status === "error" ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-sm text-destructive"
        >
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
            <p>{state.message}</p>
            {state.info.retryable ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRetry}
              >
                {t("ai.actions.retry")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
