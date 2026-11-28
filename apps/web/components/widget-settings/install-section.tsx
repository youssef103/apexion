"use client";

import { useTranslations } from "next-intl";
import { CodeBlock } from "@/components/dashboard/code-block";
import { SettingsSection } from "@/components/dashboard/settings-section";

export function InstallSection({ snippet }: { snippet: string }) {
  const t = useTranslations("widget");
  return (
    <SettingsSection
      id="install"
      title={t("settings.install.title")}
      description={
        <>
          {t("settings.install.before")}{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
            &lt;/body&gt;
          </code>{" "}
          {t("settings.install.after")}
        </>
      }
    >
      <div className="p-4 md:p-5">
        <CodeBlock code={snippet} label="index.html" />
      </div>
    </SettingsSection>
  );
}
