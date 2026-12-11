"use client";
import { useTranslations } from "next-intl";

import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CalendarDaysIcon } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import {
  AppointmentTypesSection,
  BookingSettingsSection,
  ConnectSection,
  formatSlot,
} from "@/features/appointments";
import { orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { routes } from "@/lib/routes";

function SectionLoading() {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </Card>
  );
}

function UpcomingAppointments() {
  const t = useTranslations("settings");
  const cols = useTableColumns("settings-calendars-upcoming", [
    { id: "visitor", label: t("calendars.visitor"), locked: true },
    { id: "when", label: t("calendars.when") },
    { id: "type", label: t("calendars.type") },
    { id: "status", label: t("calendars.status") },
  ]);
  const { data } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "upcoming" },
    }),
  );
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );

  const rows = data.appointments.slice(0, 10);
  const timezone = settings.schedule.timezone;

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold tracking-[-0.01em]">
            {t("calendars.upcomingTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("calendars.upcomingDescription")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ManageFieldsButton manager={cols.managerProps} />
          <Button
            nativeButton={false}
            render={<Link href={routes.appointments} />}
            variant="outline"
            size="sm"
          >
            {t("calendars.openCalendar")}
          </Button>
        </div>
      </div>
      {rows.length === 0 ? (
        <Empty className="py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CalendarDaysIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("calendars.emptyTitle")}</EmptyTitle>
            <EmptyDescription>
              {t("calendars.emptyDescription")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">
                  {t("calendars.visitor")}
                </th>
                {cols.isVisible("when") && (
                  <th className="px-3 py-2 font-medium">
                    {t("calendars.when")}
                  </th>
                )}
                {cols.isVisible("type") && (
                  <th className="px-3 py-2 font-medium">
                    {t("calendars.type")}
                  </th>
                )}
                {cols.isVisible("status") && (
                  <th className="px-3 py-2 font-medium">
                    {t("calendars.status")}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((appointment) => (
                <tr key={appointment.id}>
                  <td className="px-3 py-2.5">
                    <span className="block font-medium">
                      {appointment.visitorName}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {appointment.visitorEmail}
                    </span>
                  </td>
                  {cols.isVisible("when") && (
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                      {formatSlot(appointment.start, appointment.end, timezone)}
                    </td>
                  )}
                  {cols.isVisible("type") && (
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {appointment.typeTitle}
                    </td>
                  )}
                  {cols.isVisible("status") && (
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          appointment.status === "confirmed"
                            ? "secondary"
                            : "outline"
                        }
                      >
                        {t(`appointmentStatus.${appointment.status}`)}
                      </Badge>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/**
 * Settings view over the existing appointments and calendar-connection
 * features: the same connection, types, schedule and bookings the appointments
 * page uses, arranged as settings.
 */
export function CalendarsScreen() {
  const t = useTranslations("settings");
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("calendars.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("calendars.description")}
        </p>
      </header>
      <Tabs defaultValue="calendars" className="gap-5">
        <TabsList>
          <TabsTrigger value="calendars">
            {t("calendars.tabCalendars")}
          </TabsTrigger>
          <TabsTrigger value="preferences">
            {t("calendars.tabPreferences")}
          </TabsTrigger>
          <TabsTrigger value="availability">
            {t("calendars.tabAvailability")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="calendars" className="flex flex-col gap-5">
          <Suspense fallback={<SectionLoading />}>
            <ConnectSection />
          </Suspense>
          <Suspense fallback={<SectionLoading />}>
            <AppointmentTypesSection />
          </Suspense>
        </TabsContent>
        <TabsContent value="preferences" className="flex flex-col gap-5">
          <Suspense fallback={<SectionLoading />}>
            <BookingSettingsSection />
          </Suspense>
        </TabsContent>
        <TabsContent value="availability" className="flex flex-col gap-5">
          <Suspense fallback={<SectionLoading />}>
            <UpcomingAppointments />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );
}
