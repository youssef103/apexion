"use client";

import { DirectionProvider } from "@base-ui/react/direction-provider";
import {
  IconButton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import { FilesIcon, LayersIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, PlusIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useContext, useState, type ReactNode } from "react";
import { isRtl, type Locale } from "@/i18n/locales";
import { ExtensionsContext, useBuilderApi } from "./contexts";
import { LayersPanel } from "./layers-panel";
import { ElementsPalette } from "./palette";
import { PagesPanel } from "./pages-panel";

type RailTab = { id: string; label: string; icon: ReactNode };

/**
 * An icon-first tab. Every tab is an icon; the active one also shows its name
 * and the rest explain themselves in a tooltip. The strip never scrolls: the
 * active tab takes the spare width and truncates, the others keep a fixed size.
 */
function RailTabTrigger({ tab, active }: { tab: RailTab; active: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <TabsTrigger
            value={tab.id}
            aria-label={tab.label}
            className={
              active
                ? "h-full min-w-0 flex-1 basis-0 justify-center gap-1.5 px-2 text-xs"
                : "h-full w-8 flex-none px-0"
            }
          />
        }
      >
        {tab.icon}
        {active ? (
          <span className="min-w-0 truncate animate-in fade-in-0 duration-150 motion-reduce:animate-none">
            {tab.label}
          </span>
        ) : null}
      </TooltipTrigger>
      <TooltipContent side="bottom">{tab.label}</TooltipContent>
    </Tooltip>
  );
}

/** Left rail: Add, Layers and Pages tabs, plus any tabs supplied by extensions. */
export function LeftRail({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations("sites");
  const locale = useLocale() as Locale;
  const api = useBuilderApi();
  const extensions = useContext(ExtensionsContext);
  const [selected, setSelected] = useState("add");
  const extra = extensions?.leftTabs ?? [];

  const tabs: RailTab[] = [
    { id: "add", label: t("builder.rail.add"), icon: <PlusIcon aria-hidden /> },
    { id: "layers", label: t("builder.layers"), icon: <LayersIcon aria-hidden /> },
    { id: "pages", label: t("builder.pages"), icon: <FilesIcon aria-hidden /> },
    ...extra.map((item) => ({ id: item.id, label: item.label, icon: item.icon })),
  ];
  // An extension tab can disappear (a feature flag turns off); fall back to Add.
  const tab = tabs.some((candidate) => candidate.id === selected) ? selected : "add";

  const toggle = (
    <IconButton
      size="icon-sm"
      className="shrink-0"
      label={collapsed ? t("builder.expandPages") : t("builder.collapsePages")}
      onClick={onToggle}
    >
      {collapsed ? (
        <PanelLeftOpenIcon className="rtl:rotate-180" />
      ) : (
        <PanelLeftCloseIcon className="rtl:rotate-180" />
      )}
    </IconButton>
  );

  if (collapsed) {
    return <div className="flex justify-center p-2">{toggle}</div>;
  }

  return (
    // Base UI reads arrow-key direction from context, not from the document.
    <DirectionProvider direction={isRtl(locale) ? "rtl" : "ltr"}>
      <Tabs
        value={tab}
        onValueChange={(value) => setSelected(String(value))}
        className="min-h-0 flex-1 gap-0"
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
          <TabsList
            className="h-8 min-w-0 flex-1 justify-start gap-0.5"
            aria-label={t("builder.rail.label")}
          >
            {tabs.map((item) => (
              <RailTabTrigger key={item.id} tab={item} active={item.id === tab} />
            ))}
          </TabsList>
          {toggle}
        </div>
        <TabsContent value="add" className="flex min-h-0 flex-1 flex-col">
          <ElementsPalette />
        </TabsContent>
        <TabsContent value="layers" className="flex min-h-0 flex-1 flex-col">
          <LayersPanel />
        </TabsContent>
        <TabsContent value="pages" className="flex min-h-0 flex-1 flex-col">
          <PagesPanel />
        </TabsContent>
        {extra.map((item) => (
          <TabsContent key={item.id} value={item.id} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {item.render(api)}
          </TabsContent>
        ))}
      </Tabs>
    </DirectionProvider>
  );
}
