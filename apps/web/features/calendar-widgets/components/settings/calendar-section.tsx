"use client";

import {
  CALENDAR_WIDGET_PROVIDERS,
  type CalendarWidgetCalendar,
} from "@systemcraft/shared";
import { CalendarDaysIcon, TriangleAlertIcon } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { orpc } from "@/lib/orpc/client";
import { Controller } from "react-hook-form";
import {
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { Link } from "@/i18n/navigation";
import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";
import { settingsSectionRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import {
  WORKSPACE_CALENDAR_VALUE,
  calendarIdFromSelectValue,
  calendarSelectValue,
} from "../../lib/form";
import type { CalendarWidgetForm } from "./form";

/** Providers the seam doesn't implement yet; listed so the owner knows they're planned. */
const UPCOMING_PROVIDERS = ["microsoft", "apple"] as const;

function ConnectionBadge({ connected }: { connected: boolean }) {
  const t = useTranslations("calendarWidgets");
  return (
    <Badge variant={connected ? "secondary" : "outline"} className="gap-1.5">
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          connected ? "bg-emerald-600 dark:bg-emerald-400" : "bg-foreground/35",
        )}
      />
      {connected
        ? t("settings.calendar.connected")
        : t("settings.calendar.notConnected")}
    </Badge>
  );
}

export function CalendarSection({
  form,
  calendar,
}: {
  form: CalendarWidgetForm;
  calendar: CalendarWidgetCalendar;
}) {
  const t = useTranslations("calendarWidgets");
  const calendarsRoute = settingsSectionRoute("calendars");
  const calendarName =
    calendar.name ?? t("settings.calendar.workspaceCalendar");
  const { data: workspaceCalendars } = useQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );
  // The default calendar, then every calendar that can hold bookings.
  const options = [
    { value: WORKSPACE_CALENDAR_VALUE, label: calendarName },
    ...(workspaceCalendars ?? [])
      .filter((entry) => !entry.readOnly)
      .map((entry) => ({ value: entry.id, label: entry.name })),
  ];

  return (
    <SettingsSection
      id="calendar"
      icon={<CalendarDaysIcon />}
      title={t("settings.calendar.title")}
      description={t("settings.calendar.description")}
    >
      <SettingsRow
        label={t("settings.calendar.calendar")}
        description={t("settings.calendar.calendarHint")}
      >
        <div className="flex flex-wrap items-center gap-3">
          <Controller
            control={form.control}
            name="calendarId"
            render={({ field }) => (
              <Select
                value={calendarSelectValue(field.value)}
                onValueChange={(value) => {
                  if (typeof value === "string") {
                    field.onChange(calendarIdFromSelectValue(value));
                  }
                }}
              >
                <SelectTrigger
                  aria-label={t("settings.calendar.calendar")}
                  className="h-10 w-full max-w-xs"
                >
                  <SelectValue>
                    {(value) =>
                      options.find((option) => option.value === value)?.label ??
                      calendarName
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <ConnectionBadge connected={calendar.connected} />
        </div>
        {calendar.connected ? (
          <Link
            href={calendarsRoute}
            className="w-fit rounded-sm text-[13px] text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t("settings.calendar.manage")}
          </Link>
        ) : (
          <div
            role="note"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-amber-500/10 px-3 py-2.5 text-[13px] text-amber-950 ring-1 ring-amber-600/20 dark:text-amber-100"
          >
            <TriangleAlertIcon className="size-4 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1">
              {t("settings.calendar.notConnectedWarning")}
            </p>
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<Link href={calendarsRoute} />}
            >
              {t("settings.calendar.connect")}
            </Button>
          </div>
        )}
      </SettingsRow>

      <SettingsRow
        label={t("settings.calendar.provider")}
        description={t("settings.calendar.providerHint")}
      >
        <Controller
          control={form.control}
          name="provider"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(value) => {
                const provider = CALENDAR_WIDGET_PROVIDERS.find(
                  (option) => option === value,
                );
                if (provider) field.onChange(provider);
              }}
            >
              <SelectTrigger
                aria-label={t("settings.calendar.provider")}
                className="h-10 w-full max-w-xs"
              >
                <SelectValue>
                  <CalendarProviderIcon
                    provider={field.value}
                    className="size-4"
                  />
                  {t(`providers.${field.value}`)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {CALENDAR_WIDGET_PROVIDERS.map((provider) => (
                  <SelectItem key={provider} value={provider}>
                    <CalendarProviderIcon
                      provider={provider}
                      className="size-4"
                    />
                    {t(`providers.${provider}`)}
                  </SelectItem>
                ))}
                {UPCOMING_PROVIDERS.map((provider) => (
                  <SelectItem key={provider} value={provider} disabled>
                    <CalendarProviderIcon
                      provider={provider}
                      className="size-4"
                    />
                    {t(`providers.${provider}`)}
                    <span className="ms-auto ps-3 text-xs text-muted-foreground">
                      {t("common.comingSoon")}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
