"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  type CalendarWidgetSettings,
  type CalendarWidgetSettingsInput,
  calendarWidgetSettingsSchema,
} from "@systemcraft/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Button, Toaster } from "@systemcraft/design-system/components";
import { SaveStatus } from "@/components/widget-settings/save-status";
import {
  SetupProgress,
  type SetupStep,
} from "@/components/widget-settings/setup-progress";
import { Link } from "@/i18n/navigation";
import { orpc } from "@/lib/orpc/client";
import { toFormValues } from "../../lib/form";
import { CALENDAR_WIDGETS_ROUTE } from "../../lib/routes";
import {
  calendarWidgetPreviewUrl,
  calendarWidgetSnippet,
} from "../../lib/snippet";
import { AppearanceSection } from "./appearance-section";
import { CalendarSection } from "./calendar-section";
import { DisplaySection } from "./display-section";
import { DomainsSection } from "./domains-section";
import { FeaturesSection } from "./features-section";
import { InstallSection } from "./install-section";
import { TextsSection } from "./texts-section";
import { useCalendarWidgetAutosave } from "./use-calendar-widget-autosave";
import { WidgetSwitcher } from "./widget-switcher";
import { CalendarWidgetPreview } from "./widget-preview";

const CONFIGURED_ORIGIN = process.env.NEXT_PUBLIC_APP_URL ?? "";
const noSubscription = () => () => {};

/** The origin the snippet points at: the configured app URL, else the dashboard's own. */
function useAppOrigin(): string {
  return useSyncExternalStore(
    noSubscription,
    () => CONFIGURED_ORIGIN || window.location.origin,
    () => CONFIGURED_ORIGIN,
  );
}

/** Settings for one calendar widget. Mount with `key={widgetId}` so each widget gets a fresh form. */
export function CalendarWidgetSettingsScreen({
  widgetId,
}: {
  widgetId: string;
}) {
  const t = useTranslations("calendarWidgets");
  const { data: saved } = useSuspenseQuery(
    orpc.calendarWidgets.get.queryOptions({
      input: { widgetId },
      refetchInterval: (query) =>
        query.state.data?.snippetInstalledAt ? false : 2_000,
    }),
  );
  const origin = useAppOrigin();

  const form = useForm<
    CalendarWidgetSettingsInput,
    unknown,
    CalendarWidgetSettings
  >({
    resolver: zodResolver(calendarWidgetSettingsSchema),
    defaultValues: toFormValues(saved.settings),
    mode: "onChange",
  });
  const autosave = useCalendarWidgetAutosave(widgetId, form, saved.settings);
  const [
    mode,
    position,
    color,
    title,
    buttonLabel,
    confirmationMessage,
    features,
    allowedDomains,
  ] = useWatch({
    control: form.control,
    name: [
      "mode",
      "position",
      "color",
      "title",
      "buttonLabel",
      "confirmationMessage",
      "features",
      "allowedDomains",
    ],
  });

  const installed = saved.snippetInstalledAt !== null;
  const setupSteps: SetupStep[] = [
    {
      id: "calendar",
      label: t("settings.setup.calendarLabel"),
      hint: t("settings.setup.calendarHint"),
      href: "#calendar",
      done: saved.calendar.connected,
    },
    {
      id: "domain",
      label: t("settings.setup.domainLabel"),
      hint: t("settings.setup.domainHint"),
      href: "#domains",
      done: allowedDomains.length > 0,
    },
    {
      id: "install",
      label: t("settings.setup.installLabel"),
      hint: t("settings.setup.installHint"),
      href: "#install",
      done: installed,
    },
  ];

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-col gap-3">
        <Button
          variant="ghost"
          size="sm"
          className="-ms-2 w-fit text-muted-foreground"
          nativeButton={false}
          render={<Link href={CALENDAR_WIDGETS_ROUTE} />}
        >
          <ArrowLeftIcon
            data-icon="inline-start"
            className="rtl:rotate-180"
            aria-hidden
          />
          {t("list.backToList")}
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="flex max-w-xl flex-col gap-1.5">
            <h1 className="font-display text-2xl tracking-[-0.03em]">
              {t("settings.title")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("settings.description")}
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 @3xl:items-end">
            <SaveStatus autosave={autosave} />
            <WidgetSwitcher widget={saved.widget} />
          </div>
        </div>
      </div>
      <SetupProgress steps={setupSteps} />

      <div className="grid gap-8 @5xl:grid-cols-[minmax(0,1fr)_25rem] @5xl:items-start">
        <div className="flex min-w-0 flex-col gap-8">
          <CalendarSection form={form} calendar={saved.calendar} />
          <DisplaySection form={form} />
          <AppearanceSection form={form} />
          <TextsSection form={form} />
          <FeaturesSection form={form} />
          <DomainsSection form={form} domains={allowedDomains} />
          <InstallSection
            snippet={calendarWidgetSnippet({ origin, widgetId, mode })}
            mode={mode}
            installed={installed}
            hasDomains={allowedDomains.length > 0}
          />
        </div>
        <CalendarWidgetPreview
          state={{
            mode,
            position,
            color,
            title,
            buttonLabel,
            confirmationMessage,
            features,
          }}
          domain={allowedDomains[0] ?? t("settings.preview.domainFallback")}
          liveUrl={calendarWidgetPreviewUrl(origin, widgetId)}
          liveVersion={JSON.stringify(saved.settings)}
          className="mx-auto w-full max-w-[25rem] @5xl:sticky @5xl:top-6 @5xl:mx-0"
        />
      </div>
      <Toaster position="top-center" />
    </div>
  );
}
