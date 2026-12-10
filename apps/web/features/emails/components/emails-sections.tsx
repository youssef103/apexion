"use client";

import {
  Button,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { EmailTab } from "./emails-shared";
import type { useEmailsScreen } from "./use-emails-screen";

export function EmailsHeader({
  ctx,
}: {
  ctx: ReturnType<typeof useEmailsScreen>;
}) {
  const { t, tab, setTab, setProviderDialogOpen } = ctx;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("emails.heading")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("emails.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            value={tab}
            onValueChange={(value) => setTab(value as EmailTab)}
          >
            <TabsList variant="line">
              <TabsTrigger value="statistics">
                {t("emails.tabStatistics")}
              </TabsTrigger>
              <TabsTrigger value="campaigns">
                {t("emails.tabCampaigns")}
              </TabsTrigger>
              <TabsTrigger value="templates">
                {t("emails.tabTemplates")}
              </TabsTrigger>
              <TabsTrigger value="deliverability">
                {t("emails.tabDeliverability")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setProviderDialogOpen(true)}
          >
            {t("emails.connectProvider")}
          </Button>
        </div>
      </div>
    </>
  );
}
