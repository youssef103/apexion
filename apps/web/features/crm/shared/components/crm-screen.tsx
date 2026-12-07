"use client";
import { useTranslations } from "next-intl";

import { useState, type ReactNode } from "react";
import { IconButton } from "@systemcraft/design-system/components";
import { SettingsIcon } from "lucide-react";
import { CrmSettingsSheet } from "./crm-settings-sheet";

/**
 * Scrollable frame for a CRM tab. The tabs layout is a fixed-height,
 * overflow-hidden column, so every tab page renders inside this frame to keep
 * the lower rows and the pagination reachable on short viewports.
 *
 * `withSettings` adds the CRM settings gear (currency etc.) and its sheet.
 */
export function CrmScreen({
  children,
  withSettings = false,
}: {
  children: ReactNode;
  withSettings?: boolean;
}) {
  const t = useTranslations("crm");
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="@container mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-4 overflow-y-auto px-4 py-6 lg:px-6 lg:py-8">
      {withSettings ? (
        <div className="flex justify-end">
          <IconButton
            label={t("crmSettings")}
            variant="outline"
            onClick={() => setSettingsOpen(true)}
          >
            <SettingsIcon aria-hidden />
          </IconButton>
          <CrmSettingsSheet
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
          />
        </div>
      ) : null}
      {children}
    </div>
  );
}
