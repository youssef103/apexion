"use client";

import { CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@systemcraft/design-system/components";
import type { WidgetSettingsAutosave } from "./use-widget-settings-autosave";

function SavingDots() {
  return (
    <span aria-hidden className="flex items-center gap-0.5">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1 animate-pulse rounded-full bg-current motion-reduce:animate-none"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

function StatusContent({ autosave }: { autosave: WidgetSettingsAutosave }) {
  const t = useTranslations("widget");
  switch (autosave.status) {
    case "idle":
      return null;
    case "pending":
    case "saving":
      return (
        <>
          <SavingDots />
          {t("settings.save.saving")}
        </>
      );
    case "saved":
      return (
        <>
          <CheckIcon className="size-3.5" aria-hidden />
          {t("settings.save.saved")}
        </>
      );
    case "invalid":
      return <>{t("settings.save.invalid")}</>;
    case "failed":
      return (
        <>
          <span className="text-destructive">{t("settings.save.failed")}</span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={autosave.retry}
          >
            {t("common.retry")}
          </Button>
        </>
      );
    default: {
      const unhandled: never = autosave.status;
      return unhandled;
    }
  }
}

export function SaveStatus({ autosave }: { autosave: WidgetSettingsAutosave }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className="flex min-h-6 items-center gap-2 text-[13px] text-muted-foreground"
    >
      <StatusContent autosave={autosave} />
    </p>
  );
}
