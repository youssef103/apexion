"use client";

import { useTranslations } from "next-intl";
import { Button } from "@systemcraft/design-system/components";

/** Calendar widget pages: a failed query stays inside the page. */
export default function CalendarWidgetsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("calendarWidgets");
  return (
    <div
      role="alert"
      className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 px-4 py-16"
    >
      <h1 className="font-display text-2xl tracking-[-0.03em]">
        {t("error.title")}
      </h1>
      <p className="text-sm text-muted-foreground">{t("error.description")}</p>
      <Button onClick={reset}>{t("common.retry")}</Button>
    </div>
  );
}
