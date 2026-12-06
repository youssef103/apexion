"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@systemcraft/design-system/components";
import { CheckIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { SiteKind } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { AnalyticsPanel } from "../analytics/analytics-panel";
import { QrList } from "../qr-list";
import { QrCreateButton } from "../qr-wizard";
import { SiteSubmissions } from "../site-submissions";
import {
  AreaHeader,
  AreaIcon,
  AreaTabs,
  SectionCard,
  useSiteAreaLabel,
  useSiteAreaSingular,
} from "../sites-ui";
import { AreaExtras } from "./area-extras";
import type { SitesAreaExtensions } from "./area-meta";
import { CreateDialog } from "./create-dialog";
import { SiteList } from "./site-list";

const PAGE_CLASS =
  "mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 lg:px-6 lg:py-8";

/** Opens the create dialog from a header button. */
export function CreateTrigger({
  kind,
  extensions,
}: {
  kind: SiteKind;
  extensions?: SitesAreaExtensions;
}) {
  const t = useTranslations("sites");
  const areaSingular = useSiteAreaSingular(kind);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon className="size-4" />{" "}
        {t("create.newItem", { name: areaSingular })}
      </Button>
      <CreateDialog
        kind={kind}
        open={open}
        onOpenChange={setOpen}
        onCreateFrom={extensions?.onCreateFrom}
      />
    </>
  );
}

/** List, analytics and submissions for forms, surveys and quizzes. */
export function CaptureArea({
  kind,
  extensions,
}: {
  kind: SiteKind;
  extensions?: SitesAreaExtensions;
}) {
  const t = useTranslations("sites");
  const areaLabel = useSiteAreaLabel(kind);
  const [tab, setTab] = useState("all");
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
  const activeTab = tab === "analytics" && !features.analytics ? "all" : tab;
  return (
    <div className={PAGE_CLASS}>
      <AreaHeader
        title={areaLabel}
        description={t("list.captureDescription", { name: areaLabel })}
        icon={<AreaIcon kind={kind} className="size-5" />}
        actions={<CreateTrigger kind={kind} extensions={extensions} />}
        tabs={
          <AreaTabs
            tabs={[
              { value: "all", label: t("list.allItems", { name: areaLabel }) },
              ...(features.analytics
                ? [{ value: "analytics", label: t("common.analytics") }]
                : []),
              { value: "submissions", label: t("submissions.title") },
            ]}
            value={activeTab}
            onValueChange={setTab}
            label={t("list.areaViews", { name: areaLabel })}
          />
        }
      />
      {activeTab === "all" ? (
        <SiteList kind={kind} chromeHidden extensions={extensions} />
      ) : null}
      {activeTab === "analytics" ? <AnalyticsPanel kind={kind} /> : null}
      {activeTab === "submissions" ? <SiteSubmissions kind={kind} /> : null}
    </div>
  );
}

export function AnalyticsArea() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-6 lg:py-8">
      <AnalyticsPanel />
    </div>
  );
}

export function QrArea() {
  const t = useTranslations("sites");
  return (
    <div className={PAGE_CLASS}>
      <AreaHeader
        title={t("areas.qrCodes")}
        description={t("list.areaDescription", { name: t("areas.qrCodes") })}
        icon={<AreaIcon kind="qrCodes" className="size-5" />}
        actions={<QrCreateButton />}
      />
      <SectionCard
        title={t("extras.qrHeroTitle")}
        description={t("extras.qrHeroDescription")}
      >
        <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          {[
            t("extras.qrBenefit1"),
            t("extras.qrBenefit2"),
            t("extras.qrBenefit3"),
            t("extras.qrBenefit4"),
          ].map((text) => (
            <li
              key={text}
              className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 ring-1 ring-foreground/5"
            >
              <CheckIcon
                className="size-4 shrink-0 text-brand"
                aria-hidden="true"
              />{" "}
              {text}
            </li>
          ))}
        </ul>
      </SectionCard>
      <QrList />
      <AreaExtras kind="qrCodes" />
    </div>
  );
}

export function PortalArea({
  extensions,
}: {
  extensions?: SitesAreaExtensions;
}) {
  const t = useTranslations("sites");
  return (
    <div className={PAGE_CLASS}>
      <AreaHeader
        title={t("portal.title")}
        description={t("portal.description")}
        icon={<AreaIcon kind="clientPortal" className="size-5" />}
        actions={<CreateTrigger kind="clientPortal" extensions={extensions} />}
      />
      <SiteList kind="clientPortal" chromeHidden extensions={extensions} />
    </div>
  );
}
