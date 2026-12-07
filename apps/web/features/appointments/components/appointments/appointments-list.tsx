"use client";

import {
  type Appointment,
  type AppointmentList,
  type AppointmentStatus,
  type OwnerAppointment,
  type OwnerCancelAppointmentResult,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CheckIcon, CopyIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  FieldError,
} from "@systemcraft/design-system/components";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { AppointmentNotFoundError } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import type { CalendarView } from "@/features/appointments/client/appointments/calendar";
import { formatSlot } from "./format";

export type AppointmentView = "list" | CalendarView;

export type Range = "upcoming" | "past";

const RANGES: readonly Range[] = ["upcoming", "past"];

function rangeKey(range: Range) {
  return orpc.appointments.listAppointments.queryKey({ input: { range } });
}

/** Replaces the appointment wherever the two lists still hold it. */
function updateCachedAppointment(
  queryClient: ReturnType<typeof useQueryClient>,
  appointment: OwnerAppointment,
) {
  for (const range of RANGES) {
    queryClient.setQueryData<AppointmentList>(rangeKey(range), (current) =>
      current?.appointments.some((entry) => entry.id === appointment.id)
        ? {
            appointments: current.appointments.map((entry) =>
              entry.id === appointment.id ? appointment : entry,
            ),
          }
        : current,
    );
  }
}

function StatusBadge({ status }: { status: AppointmentStatus }) {
  const t = useTranslations("appointments");
  switch (status) {
    case "pending":
      return (
        <Badge
          variant="outline"
          className="border-transparent bg-warning/15 text-warning"
        >
          {t("status.pending")}
        </Badge>
      );
    case "confirmed":
      return <Badge variant="outline">{t("status.confirmed")}</Badge>;
    case "cancelled":
      return (
        <Badge variant="outline" className="text-muted-foreground line-through">
          {t("status.cancelled")}
        </Badge>
      );
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function CancelAppointmentButton({
  appointment,
  timezone,
  onStaleRemoteEvent,
}: {
  appointment: Appointment;
  timezone: string;
  /** The owner's cancel can finish locally while Calendar is disconnected,
   * so the remote event may survive. */
  onStaleRemoteEvent: (id: string) => void;
}) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const cancel = useMutation({
    mutationFn: async () => {
      const [, result] = await safe<OwnerCancelAppointmentResult>(
        client.appointments.cancelAppointment({ id: appointment.id }),
      );
      if (!result) {
        throw new Error(t("list.cancelFailed"));
      }
      return result;
    },
    onSuccess: (result) => {
      updateCachedAppointment(queryClient, result.appointment);
      if (result.remoteEventRemoved === false) {
        onStaleRemoteEvent(appointment.id);
      }
      setOpen(false);
      toast.success(t("list.cancelledToast"));
    },
    onError: (error) => {
      if (error instanceof AppointmentNotFoundError) {
        for (const range of ["upcoming", "past"] as const) {
          queryClient.setQueryData<AppointmentList>(
            rangeKey(range),
            (current) =>
              current
                ? {
                    appointments: current.appointments.filter(
                      (entry) => entry.id !== appointment.id,
                    ),
                  }
                : current,
          );
        }
        setOpen(false);
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (cancel.isPending) return;
        if (next) cancel.reset();
        setOpen(next);
      }}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={cancel.isPending}
        onClick={() => {
          cancel.reset();
          setOpen(true);
        }}
        className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2Icon className="size-3.5" aria-hidden />
        {t("common.cancel")}
      </Button>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="leading-snug">
            {t("list.cancelTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("list.cancelDescription", {
              slot: formatSlot(appointment.start, appointment.end, timezone),
              name: appointment.visitorName,
            })}
          </DialogDescription>
        </DialogHeader>
        {cancel.isError ? (
          <FieldError>{t("list.cancelFailed")}</FieldError>
        ) : null}
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" />}
            disabled={cancel.isPending}
          >
            {t("list.keepAppointment")}
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {cancel.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}
            {t("list.cancelAppointment")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CopyManageLinkButton({ appointmentId }: { appointmentId: string }) {
  const t = useTranslations("appointments");
  const [copied, setCopied] = useState(false);
  const copy = useMutation({
    mutationFn: async () => {
      const [, result] = await safe<{ url: string }>(
        client.appointments.getManageLink({ id: appointmentId }),
      );
      if (!result) throw new Error(t("list.linkFailed"));
      await navigator.clipboard.writeText(result.url);
      return result.url;
    },
    onSuccess: () => {
      setCopied(true);
      toast.success(t("list.linkCopied"));
      window.setTimeout(() => setCopied(false), 2000);
    },
    onError: () => toast.error(t("list.linkFailed")),
  });
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={copy.isPending}
      onClick={() => copy.mutate()}
      className="shrink-0"
    >
      {copy.isPending ? (
        <Loader2Icon
          className="animate-spin"
          data-icon="inline-start"
          aria-hidden
        />
      ) : copied ? (
        <CheckIcon className="size-3.5" aria-hidden />
      ) : (
        <CopyIcon className="size-3.5" aria-hidden />
      )}
      {copied ? t("common.copied") : t("common.copyLink")}
    </Button>
  );
}
export function AppointmentRow({
  appointment,
  range,
  timezone,
  staleRemoteEvent,
  onStaleRemoteEvent,
}: {
  appointment: OwnerAppointment;
  range: Range;
  timezone: string;
  staleRemoteEvent: boolean;
  onStaleRemoteEvent: (id: string) => void;
}) {
  const t = useTranslations("appointments");
  const cancellable =
    range === "upcoming" &&
    (appointment.status === "pending" || appointment.status === "confirmed");
  return (
    <li className="grid min-w-0 gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:pr-6 md:pl-6">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium tabular-nums">
          {formatSlot(appointment.start, appointment.end, timezone)}
        </span>
        <span className="text-xs break-words text-muted-foreground">
          {appointment.visitorName} · {appointment.visitorEmail} ·{" "}
          {appointment.typeTitle} (
          {t("list.minutes", { count: appointment.typeDurationMinutes })})
        </span>
        {appointment.notes ? (
          <span className="text-xs whitespace-normal text-muted-foreground italic">
            “{appointment.notes}”
          </span>
        ) : null}
        {appointment.internalNotes ? (
          <span className="text-xs break-words text-muted-foreground">
            {t("newAppointment.internalNotes")}: {appointment.internalNotes}
          </span>
        ) : null}
        {appointment.contactId ? (
          <span className="text-xs break-words text-muted-foreground">
            {t("newAppointment.contactId")}: {appointment.contactId}
          </span>
        ) : null}
        {appointment.opportunityId ? (
          <span className="text-xs break-words text-muted-foreground">
            {t("newAppointment.opportunityId")}: {appointment.opportunityId}
          </span>
        ) : null}
        {staleRemoteEvent ? (
          <span className="text-xs whitespace-normal text-warning">
            {t("list.staleRemoteEvent")}
          </span>
        ) : null}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-2 md:justify-end">
        {appointment.googleMeetLink && appointment.status !== "cancelled" ? (
          <a
            href={appointment.googleMeetLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center px-2 text-sm text-primary underline-offset-4 hover:underline"
          >
            {t("list.joinLink")}
          </a>
        ) : null}
        {appointment.status !== "cancelled" ? (
          <CopyManageLinkButton appointmentId={appointment.id} />
        ) : null}
        <StatusBadge status={appointment.status} />
        {cancellable ? (
          <CancelAppointmentButton
            appointment={appointment}
            timezone={timezone}
            onStaleRemoteEvent={onStaleRemoteEvent}
          />
        ) : null}
      </div>
    </li>
  );
}

function RangeList({ range }: { range: Range }) {
  const t = useTranslations("appointments");
  const { data: status } = useSuspenseQuery(
    orpc.calendarConnection.getStatus.queryOptions(),
  );
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  const {
    data: { appointments },
  } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({ input: { range } }),
  );
  // Cancel results can report that the Google event may survive.
  const [staleRemoteEvents, setStaleRemoteEvents] = useState<Set<string>>(
    new Set(),
  );
  const timezone = settings.schedule.timezone;
  const markStaleRemoteEvent = (id: string) =>
    setStaleRemoteEvents((previous) => new Set(previous).add(id));

  if (appointments.length === 0) {
    if (!status.connected) {
      return (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-sm text-muted-foreground">
            {t("list.noAppointmentsConnectStart")}{" "}
            <a
              href="#calendar-connection"
              className="text-primary underline-offset-4 hover:underline"
            >
              {t("connect.googleCalendar")}
            </a>{" "}
            {t("list.noAppointmentsConnectEnd")}
          </p>
        </div>
      );
    }
    return (
      <Empty className="py-8">
        <EmptyHeader>
          <EmptyTitle>
            {range === "upcoming"
              ? t("list.emptyUpcoming")
              : t("list.emptyPast")}
          </EmptyTitle>
          <EmptyDescription>
            {range === "upcoming"
              ? t("list.emptyUpcomingHint")
              : t("list.emptyPastHint")}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <ul className="divide-y">
      {appointments.map((appointment) => (
        <AppointmentRow
          key={appointment.id}
          appointment={appointment}
          range={range}
          timezone={timezone}
          staleRemoteEvent={staleRemoteEvents.has(appointment.id)}
          onStaleRemoteEvent={markStaleRemoteEvent}
        />
      ))}
    </ul>
  );
}

function PastAppointments() {
  const t = useTranslations("appointments");
  const {
    data: { appointments },
  } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "past" },
    }),
  );

  if (appointments.length === 0) return null;

  return (
    <details className="border-t border-foreground/10">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-5 text-sm font-medium marker:text-muted-foreground md:px-6">
        {t("list.pastAppointments")}
        <Badge variant="outline">{appointments.length}</Badge>
      </summary>
      <RangeList range="past" />
    </details>
  );
}

/** Appointment list or calendar workspace; past bookings stay in a disclosure. */
export function AppointmentsSection({
  view,
  onViewChange,
  calendar,
}: {
  view: AppointmentView;
  onViewChange: (view: AppointmentView) => void;
  calendar: ReactNode;
}) {
  const t = useTranslations("appointments");
  const views: readonly AppointmentView[] = ["list", "day", "week", "month"];
  const viewLabels: Record<AppointmentView, string> = {
    list: t("list.viewList"),
    day: t("list.viewDay"),
    week: t("list.viewWeek"),
    month: t("list.viewMonth"),
  };

  return (
    <SettingsSection
      id="appointments"
      title={t("title")}
      description={t("list.sectionDescription")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 md:p-5">
        <span className="text-xs font-medium text-muted-foreground">
          {t("list.view")}
        </span>
        <div
          role="group"
          aria-label={t("list.viewLabel")}
          className="flex w-full items-center gap-1 rounded-lg bg-muted p-1 sm:w-fit"
        >
          {views.map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={view === option ? "default" : "ghost"}
              aria-pressed={view === option}
              onClick={() => onViewChange(option)}
              className="min-w-0 flex-1 px-2 sm:flex-none"
            >
              {viewLabels[option]}
            </Button>
          ))}
        </div>
      </div>
      {view === "list" ? (
        <>
          <RangeList range="upcoming" />
          <PastAppointments />
        </>
      ) : (
        calendar
      )}
    </SettingsSection>
  );
}
