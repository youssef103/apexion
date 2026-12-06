"use client";

import {
  Card,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { PortalFilesTab } from "./portal/files-tab";
import { PortalInvitesTab } from "./portal/invites-tab";
import type { SiteDocument } from "@systemcraft/shared";
import {
  PortalSettingsTab,
  type PortalSettingsValues,
} from "./portal/settings-tab";

/**
 * Owner-side management for the native Client Portal. Every tab stays mounted
 * so switching tabs never drops a running upload's progress, a freshly created
 * invite link (shown once) or half-typed settings.
 */
export function PortalOwnerPanel({
  objectId,
  document,
  onApplySettings,
  saving,
  unsaved,
}: {
  objectId: string;
  /** The editor's draft; settings are written through it. */
  document: SiteDocument;
  onApplySettings: (values: PortalSettingsValues) => void;
  saving: boolean;
  unsaved: boolean;
}) {
  const t = useTranslations("sites");
  return (
    <Card className="p-5">
      <Tabs defaultValue="invites">
        <TabsList>
          <TabsTrigger value="invites">{t("portal.invites")}</TabsTrigger>
          <TabsTrigger value="files">{t("portal.files")}</TabsTrigger>
          <TabsTrigger value="settings">{t("common.settings")}</TabsTrigger>
        </TabsList>
        <TabsContent value="invites" keepMounted>
          <PortalInvitesTab objectId={objectId} />
        </TabsContent>
        <TabsContent value="files" keepMounted>
          <PortalFilesTab objectId={objectId} />
        </TabsContent>
        <TabsContent value="settings" keepMounted>
          <PortalSettingsTab
            document={document}
            onApply={onApplySettings}
            saving={saving}
            unsaved={unsaved}
          />
        </TabsContent>
      </Tabs>
    </Card>
  );
}
