"use client";

import { Button, Skeleton } from "@systemcraft/design-system/components";
import { CalendarOffIcon } from "lucide-react";
import { useTranslations } from "next-intl";

export function CalendarLoadingState({ rows = 3 }: { rows?: number }) {
  const t = useTranslations("calendarEmbed");
  return (
    <div
      role="status"
      aria-label={t("states.loading")}
      className="flex flex-col gap-2"
    >
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-12 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function CalendarSlotsLoadingState() {
  const t = useTranslations("calendarEmbed");
  return (
    <div
      role="status"
      aria-label={t("states.loading")}
      className="flex flex-col gap-2"
    >
      <Skeleton className="h-8 w-full rounded-lg" />
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-8 rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export function CalendarErrorState({
  message,
  onRetry,
}: {
  message?: string;
  onRetry: () => void;
}) {
  const t = useTranslations("calendarEmbed");
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 py-6 text-center"
    >
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{t("states.errorTitle")}</p>
        <p className="text-sm text-muted-foreground">
          {message ?? t("states.errorBody")}
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("states.retry")}
      </Button>
    </div>
  );
}

export function CalendarUnavailableState() {
  const t = useTranslations("calendarEmbed");
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-2 py-8 text-center"
    >
      <CalendarOffIcon className="size-6 text-muted-foreground" aria-hidden />
      <p className="text-sm font-medium">{t("states.unavailableTitle")}</p>
      <p className="text-sm text-muted-foreground">
        {t("states.unavailableBody")}
      </p>
    </div>
  );
}
