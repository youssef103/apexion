"use client";

import type { CalendarWidgetMode } from "@systemcraft/shared";
import { CheckIcon, CodeIcon, PanelsTopLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { CodeBlock } from "@/components/dashboard/code-block";
import { SettingsSection } from "@/components/dashboard/settings-section";

const codeClass = "rounded bg-muted px-1 py-0.5 font-mono text-xs";

export function InstallSection({
  snippet,
  mode,
  installed,
  hasDomains,
}: {
  snippet: string;
  mode: CalendarWidgetMode;
  installed: boolean;
  hasDomains: boolean;
}) {
  const t = useTranslations("calendarWidgets");

  return (
    <SettingsSection
      id="install"
      icon={<CodeIcon />}
      title={t("settings.install.title")}
      description={
        mode === "floating" ? (
          <>
            {t("settings.install.floatingBefore")}{" "}
            <code dir="ltr" className={codeClass}>
              &lt;/body&gt;
            </code>{" "}
            {t("settings.install.floatingAfter")}
          </>
        ) : (
          t("settings.install.inlineDescription")
        )
      }
    >
      <div className="flex flex-col gap-3 p-4 md:p-5" dir="ltr">
        <CodeBlock code={snippet} label={t("settings.install.label")} />
      </div>
      {hasDomains ? null : (
        <p
          role="note"
          className="px-4 pb-1 text-[13px] text-foreground md:px-5"
        >
          {t("settings.install.noDomains")}
        </p>
      )}
      <p className="flex items-center gap-2 px-4 py-3 text-[13px] text-muted-foreground md:px-5">
        {installed ? (
          <CheckIcon className="size-4 shrink-0" aria-hidden />
        ) : (
          <span
            aria-hidden
            className="ms-1 me-1 size-1.5 shrink-0 rounded-full bg-foreground/30"
          />
        )}
        {installed
          ? t("settings.install.installed")
          : t("settings.install.notInstalled")}
      </p>
      <div className="flex items-start gap-3 px-4 py-4 md:px-5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <PanelsTopLeftIcon className="size-4" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-sm font-medium">
            {t("settings.install.sitesTitle")}
          </h3>
          <p className="text-[13px]/snug text-muted-foreground">
            {mode === "floating"
              ? t("settings.install.sitesFloating")
              : t("settings.install.sitesInline")}
          </p>
        </div>
      </div>
    </SettingsSection>
  );
}
