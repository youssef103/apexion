"use client";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { MonitorIcon, SmartphoneIcon, TabletIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { findBlockParents } from "../page-builder-state";
import { deviceBreakpoint } from "../page-builder-style";
import { BLOCK_ICONS, useBlockLabel } from "./block-meta";
import { useBuilderView } from "./contexts";
import { GlobalStylesPanel } from "./global-styles-panel";
import { BlockAdvancedTab, BlockContentTab, BlockStyleTab } from "./inspector-block";
import { PageSettingsPanel } from "./inspector-page";
import {
  ColumnPanel,
  SectionAdvancedTab,
  SectionLayoutTab,
  SectionStyleTab,
} from "./inspector-section";

const DEVICE_ICONS = { desktop: MonitorIcon, tablet: TabletIcon, phone: SmartphoneIcon } as const;

type BlockTab = "content" | "style" | "advanced";
type SectionTab = "layout" | "style" | "advanced";
type PageTab = "page" | "global";

function Header({ title, subtitle, icon }: { title: string; subtitle?: string; icon?: React.ReactNode }) {
  const t = useTranslations("sites");
  const { device } = useBuilderView();
  const DeviceIcon = DEVICE_ICONS[device];
  return (
    <div className="flex items-start gap-2.5 border-b px-4 py-3">
      {icon ? (
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4">
          {icon}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        {subtitle ? <p className="truncate text-xs text-muted-foreground">{subtitle}</p> : null}
      </div>
      <span
        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-1.5 py-1 text-[11px] font-medium text-muted-foreground"
        title={t("builder.responsive.editingDevice", { device: t(`editor.device.${device}`) })}
      >
        <DeviceIcon className="size-3" aria-hidden />
        {t(`editor.device.${device}`)}
      </span>
    </div>
  );
}

function TabBar<T extends string>({
  tabs,
  label,
}: {
  tabs: readonly { value: T; label: string }[];
  label: string;
}) {
  return (
    <TabsList className="mx-4 mt-3 w-[calc(100%-2rem)]" aria-label={label}>
      {tabs.map((tab) => (
        <TabsTrigger key={tab.value} value={tab.value} className="text-xs">
          {tab.label}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

const panelClass = "min-h-0 flex-1 overflow-y-auto px-4 py-4";

/** The right-hand inspector: page and global styles, or the selected element. */
export function Inspector() {
  const t = useTranslations("sites");
  const blockLabel = useBlockLabel();
  const view = useBuilderView();
  const [blockTab, setBlockTab] = useState<BlockTab>("content");
  const [sectionTab, setSectionTab] = useState<SectionTab>("layout");
  const [pageTab, setPageTab] = useState<PageTab>("page");
  const { active, selectedBlock, selectedSection, selection, device } = view;
  const breakpoint = deviceBreakpoint(device);

  if (!active) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <Header title={t("builder.elementSettings")} />
        <p className="px-4 py-4 text-sm text-muted-foreground">{t("builder.emptyPages")}</p>
      </div>
    );
  }

  if (selectedBlock) {
    const Icon = BLOCK_ICONS[selectedBlock.type];
    const parents = findBlockParents(active, selectedBlock.id);
    return (
      <Tabs
        value={blockTab}
        onValueChange={(value) => setBlockTab(value as BlockTab)}
        className="min-h-0 flex-1 gap-0"
      >
        <Header
          title={blockLabel(selectedBlock.type)}
          subtitle={parents?.section.name ?? active.name}
          icon={<Icon aria-hidden />}
        />
        <TabBar
          label={t("builder.inspector.tabsLabel")}
          tabs={[
            { value: "content", label: t("builder.inspector.tabContent") },
            { value: "style", label: t("builder.inspector.tabStyle") },
            { value: "advanced", label: t("builder.inspector.tabAdvanced") },
          ]}
        />
        <TabsContent value="content" className={panelClass}>
          <BlockContentTab key={selectedBlock.id} block={selectedBlock} page={active} />
        </TabsContent>
        <TabsContent value="style" className={panelClass}>
          <BlockStyleTab block={selectedBlock} breakpoint={breakpoint} />
        </TabsContent>
        <TabsContent value="advanced" className={panelClass}>
          <BlockAdvancedTab key={selectedBlock.id} block={selectedBlock} page={active} />
        </TabsContent>
      </Tabs>
    );
  }

  if (selectedSection && selection?.kind === "column") {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <Header
          title={t("builder.columnSettings")}
          subtitle={selectedSection.name}
        />
        <div className={panelClass}>
          <ColumnPanel section={selectedSection} columnId={selection.id} />
        </div>
      </div>
    );
  }

  if (selectedSection) {
    const index = active.sections?.findIndex((section) => section.id === selectedSection.id) ?? -1;
    return (
      <Tabs
        value={sectionTab}
        onValueChange={(value) => setSectionTab(value as SectionTab)}
        className="min-h-0 flex-1 gap-0"
      >
        <Header title={selectedSection.name} subtitle={t("builder.sectionSettings")} />
        <TabBar
          label={t("builder.inspector.tabsLabel")}
          tabs={[
            { value: "layout", label: t("builder.inspector.tabLayout") },
            { value: "style", label: t("builder.inspector.tabStyle") },
            { value: "advanced", label: t("builder.inspector.tabAdvanced") },
          ]}
        />
        <TabsContent value="layout" className={panelClass}>
          <SectionLayoutTab key={selectedSection.id} section={selectedSection} breakpoint={breakpoint} />
        </TabsContent>
        <TabsContent value="style" className={panelClass}>
          <SectionStyleTab section={selectedSection} breakpoint={breakpoint} />
        </TabsContent>
        <TabsContent value="advanced" className={panelClass}>
          <SectionAdvancedTab
            section={selectedSection}
            index={index}
            count={active.sections?.length ?? 0}
          />
        </TabsContent>
      </Tabs>
    );
  }

  return (
    <Tabs
      value={pageTab}
      onValueChange={(value) => setPageTab(value as PageTab)}
      className="min-h-0 flex-1 gap-0"
    >
      <Header title={active.name} subtitle={t("builder.inspector.pageSubtitle")} />
      <TabBar
        label={t("builder.inspector.tabsLabel")}
        tabs={[
          { value: "page", label: t("builder.inspector.tabPage") },
          { value: "global", label: t("builder.global.title") },
        ]}
      />
      <TabsContent value="page" className={panelClass}>
        <p className="mb-4 text-xs text-muted-foreground">
          {t("builder.selectElement")} {t("builder.dragToReorder")}
        </p>
        <PageSettingsPanel key={active.id} />
      </TabsContent>
      <TabsContent value="global" className={panelClass}>
        <GlobalStylesPanel />
      </TabsContent>
    </Tabs>
  );
}
