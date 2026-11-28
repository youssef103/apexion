"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  DEFAULT_GREETING,
  defaultAgentName,
  type WidgetSettings,
  type WidgetSettingsInput,
  widgetSettingsSchema,
} from "@systemcraft/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useDashboardAccent } from "@/components/dashboard/accent-provider";
import { Toaster } from "@systemcraft/design-system/components";
import type { WidgetAppearance } from "@/components/widget/types";
import { widgetAccent } from "@/components/widget/widget-theme";
import { orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { generatedAgentAvatarUrl } from "@/lib/widget/agent-avatar";
import { EMBED_SCRIPT_URL, embedSnippet } from "@/lib/widget/embed-snippet";
import { InstallSection } from "./install-section";
import { LeadCaptureSection } from "./lead-capture-section";
import { MessagesSection } from "./messages-section";
import { PageHeader } from "./page-header";
import { SetupProgress, type SetupStep } from "./setup-progress";
import { useAvatarUpload } from "./use-avatar-upload";
import { useWidgetSettingsAutosave } from "./use-widget-settings-autosave";
import { WidgetPreview } from "./widget-preview";
import { WidgetSelector } from "./widget-selector";
import { AppearanceSection } from "./appearance-section";
import { DomainsSection } from "./domains-section";
import { KnowledgeSection } from "./knowledge-section";

function buildAppearance({
  hasKnowledge,
  displayName,
  avatarUrl,
  color,
  position,
  greeting,
  suggestedQuestions,
}: {
  hasKnowledge: boolean;
  displayName: string;
  avatarUrl: string;
  color: WidgetSettings["color"];
  position: WidgetSettings["position"];
  greeting: string;
  suggestedQuestions: readonly string[];
}): WidgetAppearance {
  return {
    agentEnabled: hasKnowledge,
    agentName: displayName,
    agentAvatarUrl: avatarUrl,
    color,
    position,
    greeting: greeting.trim() || DEFAULT_GREETING,
    suggestedQuestions,
  };
}

type SetupTranslator = (
  key:
    | "settings.setup.sourceLabel"
    | "settings.setup.sourceHint"
    | "settings.setup.domainLabel"
    | "settings.setup.domainHint"
    | "settings.setup.installLabel"
    | "settings.setup.installHint",
) => string;

function buildSetupSteps({
  hasKnowledge,
  domainAdded,
  installed,
  t,
}: {
  hasKnowledge: boolean;
  domainAdded: boolean;
  installed: boolean;
  t: SetupTranslator;
}): readonly SetupStep[] {
  return [
    {
      id: "source",
      label: t("settings.setup.sourceLabel"),
      hint: t("settings.setup.sourceHint"),
      href: routes.knowledge,
      done: hasKnowledge,
    },
    {
      id: "domain",
      label: t("settings.setup.domainLabel"),
      hint: t("settings.setup.domainHint"),
      href: "#domains",
      done: domainAdded,
    },
    {
      id: "install",
      label: t("settings.setup.installLabel"),
      hint: t("settings.setup.installHint"),
      href: "#install",
      done: installed,
    },
  ];
}

export function WidgetSettingsScreen() {
  const t = useTranslations("widget");
  const {
    data: { workspace },
  } = useSuspenseQuery(orpc.owner.getCurrent.queryOptions());

  const { data: widgets } = useSuspenseQuery(orpc.widgets.list.queryOptions());
  const [widgetId, setWidgetId] = useState(() => widgets[0]?.id ?? "");
  const { data: saved } = useSuspenseQuery(
    orpc.widgetSettings.get.queryOptions({ input: { widgetId } }),
  );
  const { data: knowledge } = useSuspenseQuery(
    orpc.knowledge.get.queryOptions(),
  );
  const hasKnowledge =
    knowledge.hasKnowledge ||
    knowledge.sources.some((source) => source.status === "ready");

  const form = useForm<WidgetSettingsInput, unknown, WidgetSettings>({
    resolver: zodResolver(widgetSettingsSchema),
    defaultValues: saved.settings,
    mode: "onChange",
  });
  // Switching widgets loads a different settings snapshot into the same form.
  const lastWidgetId = useRef(widgetId);
  useEffect(() => {
    if (lastWidgetId.current === widgetId) return;
    lastWidgetId.current = widgetId;
    form.reset(saved.settings);
  }, [widgetId, form, saved.settings]);
  const autosave = useWidgetSettingsAutosave(widgetId, form, saved.settings);
  const [
    agentName,
    color,
    position,
    greeting,
    allowedDomains,
    knowledgeSourceIds,
  ] = useWatch({
    control: form.control,
    name: [
      "agentName",
      "color",
      "position",
      "greeting",
      "allowedDomains",
      "knowledgeSourceIds",
    ],
  });
  // The preview and checklist should follow this widget's own source set, not
  // the workspace-wide one the agent config screen uses.
  const selectedIds = knowledgeSourceIds ?? [];
  const widgetHasKnowledge =
    selectedIds.length === 0
      ? hasKnowledge
      : knowledge.sources.some(
          (source) =>
            selectedIds.includes(source.id) && source.status === "ready",
        );

  const { setColor: setDashboardColor } = useDashboardAccent();
  useEffect(() => setDashboardColor(color), [color, setDashboardColor]);

  const avatarUpload = useAvatarUpload(widgetId);
  const displayName = agentName.trim() || defaultAgentName(workspace.name);
  const generatedAvatarUrl = useMemo(
    () => generatedAgentAvatarUrl(displayName, widgetAccent(color).background),
    [displayName, color],
  );
  const avatarUrl = avatarUpload.url ?? generatedAvatarUrl;

  const appearance = buildAppearance({
    hasKnowledge: widgetHasKnowledge,
    displayName,
    avatarUrl,
    color,
    position,
    greeting,
    suggestedQuestions: knowledge.suggestedQuestions,
  });

  const setupSteps = buildSetupSteps({
    hasKnowledge: widgetHasKnowledge,
    domainAdded: allowedDomains.length > 0,
    installed: saved.snippetInstalledAt !== null,
    t,
  });

  return (
    <div className="@container flex flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <PageHeader
        autosave={autosave}
        widgetSelector={
          <WidgetSelector selectedId={widgetId} onSelect={setWidgetId} />
        }
      />
      <SetupProgress steps={setupSteps} />

      <div className="grid gap-8 @5xl:grid-cols-[minmax(0,1fr)_25rem] @5xl:items-start">
        <div className="flex min-w-0 flex-col gap-8">
          <AppearanceSection
            form={form}
            agentName={displayName}
            avatarUrl={avatarUrl}
            upload={avatarUpload}
          />
          <MessagesSection
            form={form}
            greeting={greeting}
            questions={knowledge.suggestedQuestions}
            hasKnowledge={hasKnowledge}
          />
          <LeadCaptureSection form={form} />
          <DomainsSection form={form} domains={allowedDomains} />
          <KnowledgeSection form={form} />
          <InstallSection snippet={embedSnippet(EMBED_SCRIPT_URL, widgetId)} />
        </div>
        <WidgetPreview
          appearance={appearance}
          domain={allowedDomains[0] ?? "yourwebsite.com"}
          className="mx-auto w-full max-w-[25rem] @5xl:sticky @5xl:top-6 @5xl:mx-0"
        />
      </div>
      <Toaster position="top-center" />
    </div>
  );
}
