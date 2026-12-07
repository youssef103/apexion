"use client";
import { useTranslations } from "next-intl";

import { useState } from "react";
import { IconButton } from "@systemcraft/design-system/components";
import { SettingsIcon } from "lucide-react";
import { CompaniesTab } from "@/features/crm/companies";
import { ContactsTab } from "@/features/crm/contacts";
import { CrmSettingsSheet } from "./crm-settings-sheet";
import { PipelineTab } from "@/features/crm/pipeline";

export type CrmSection = "pipeline" | "contacts" | "companies";

const SECTION_META = (
  t: (key: string) => string,
): Record<CrmSection, { title: string; description: string }> => ({
  pipeline: {
    title: t("pipeline"),
    description: t("trackYourOpportunitiesFromFirstStageToWonOrLost"),
  },
  contacts: {
    title: t("contacts"),
    description: t("thePeopleBehindTheCompaniesYouSellTo"),
  },
  companies: {
    title: t("companies"),
    description: t("theBusinessesYourOpportunitiesAreWith"),
  },
});

function SectionBody({
  section,
  initialListId,
}: {
  section: CrmSection;
  initialListId?: string;
}) {
  switch (section) {
    case "pipeline":
      return <PipelineTab />;
    case "contacts":
      return <ContactsTab initialListId={initialListId} />;
    case "companies":
      return <CompaniesTab />;
    default: {
      const exhaustive: never = section;
      return exhaustive;
    }
  }
}

export function CrmScreen({
  section,
  initialListId,
}: {
  section: CrmSection;
  /** Saved smart list to apply on a list-specific URL. */
  initialListId?: string;
}) {
  const t = useTranslations("crm");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const meta = SECTION_META(t)[section];

  return (
    <div className="@container mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-6 overflow-y-auto px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {meta.title}
          </h1>
          <p className="text-sm text-muted-foreground">{meta.description}</p>
        </div>
        {section !== "contacts" ? (
          <IconButton
            label={t("crmSettings")}
            variant="outline"
            onClick={() => setSettingsOpen(true)}
          >
            <SettingsIcon aria-hidden />
          </IconButton>
        ) : null}
      </div>
      <SectionBody section={section} initialListId={initialListId} />
      <CrmSettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}
