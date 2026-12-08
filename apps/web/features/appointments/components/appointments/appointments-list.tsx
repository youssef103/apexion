"use client";

import {
  APPOINTMENT_STATUSES,
  type Appointment,
  type AppointmentList,
  type AppointmentStatus,
  type OwnerAppointment,
  type OwnerCancelAppointmentResult,
} from "@systemcraft/shared";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  CalendarClockIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  Loader2Icon,
  Trash2Icon,
  VideoIcon,
} from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { CalendarDot, useCalendarScope } from "../calendars/calendar-scope";
import { toast } from "sonner";
import {
  Avatar,
  AvatarFallback,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { AppointmentNotFoundError } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";
import {
  dateKeyAtInstant,
  type CalendarView,
} from "@/features/appointments/client/appointments/calendar";
import { formatSlot } from "./format";

export type AppointmentView = "list" | CalendarView;

export type Range = "upcoming" | "past";

const RANGES: readonly Range[] = ["upcoming", "past"];
const UPCOMING_PREVIEW_COUNT = 5;
const STATUS_FILTERS = ["all", ...APPOINTMENT_STATUSES] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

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
      return (
        <Badge
          variant="outline"
          className="border-transparent bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
        >
          {t("status.confirmed")}
        </Badge>
      );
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
  featured = false,
  detailed = false,
}: {
  appointment: OwnerAppointment;
  range: Range;
  timezone: string;
  staleRemoteEvent: boolean;
  onStaleRemoteEvent: (id: string) => void;
  featured?: boolean;
  detailed?: boolean;
}) {
  const t = useTranslations("appointments");
  const scope = useCalendarScope();
  const calendar = scope.calendarOf(appointment);
  const slot = formatSlot(appointment.start, appointment.end, timezone);
  const cancellable =
    range === "upcoming" &&
    (appointment.status === "pending" || appointment.status === "confirmed");
  if (!scope.matches(appointment)) return null;
  return (
    <li
      className={
        featured
          ? "flex min-w-0 flex-col gap-3"
          : "grid min-w-0 gap-3 px-5 py-4 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center"
      }
    >
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          detailed ? "gap-2" : "gap-0.5",
        )}
      >
        <div
          className={cn(
            "flex flex-wrap items-center gap-2",
            !detailed && "justify-between",
          )}
        >
          <span
            className={
              featured || detailed
                ? "text-base font-semibold wrap-anywhere tabular-nums"
                : "text-sm font-medium tabular-nums"
            }
          >
            {detailed ? appointment.typeTitle : slot}
          </span>
          <StatusBadge status={appointment.status} />
        </div>
        {detailed ? (
          <div className="flex items-start gap-1.5 text-[13px] text-muted-foreground tabular-nums">
            <CalendarClockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {slot} ·{" "}
              {t("list.minutes", { count: appointment.typeDurationMinutes })}
            </span>
          </div>
        ) : (
          <>
            <span className="text-[13px] wrap-anywhere">
              {appointment.visitorName} · {appointment.visitorEmail}
            </span>
            <span className="text-[13px] wrap-anywhere text-muted-foreground">
              {appointment.typeTitle} (
              {t("list.minutes", { count: appointment.typeDurationMinutes })})
            </span>
          </>
        )}
        {calendar ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarDot color={calendar.color} />
            {calendar.name}
          </span>
        ) : null}
        {appointment.notes && detailed ? (
          <div className="rounded-lg bg-muted/50 px-3 py-2 text-[13px]">
            <p className="font-medium">{t("list.aboutAppointment")}</p>
            <p className="mt-0.5 wrap-anywhere whitespace-pre-wrap text-muted-foreground">
              {appointment.notes}
            </p>
          </div>
        ) : appointment.notes ? (
          <span
            className={
              featured
                ? "mt-2 rounded-lg bg-muted px-3 py-2 text-[13px] wrap-anywhere"
                : "text-xs wrap-anywhere text-muted-foreground italic"
            }
          >
            “{appointment.notes}”
          </span>
        ) : null}
        {detailed ? (
          <div className="flex items-center gap-2.5">
            <Avatar aria-hidden>
              <AvatarFallback>
                {appointment.visitorName
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => Array.from(part)[0])
                  .join("")
                  .toLocaleUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="text-[13px] font-medium wrap-anywhere">
                {appointment.visitorName}
              </p>
              <p className="text-xs wrap-anywhere text-muted-foreground">
                {appointment.visitorEmail} ·{" "}
                {t("list.attendeeCount", { count: 1 })}
              </p>
            </div>
          </div>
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
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-wrap items-center gap-2",
          detailed && "@2xl:justify-end @2xl:self-start",
        )}
      >
        {appointment.googleMeetLink && appointment.status !== "cancelled" ? (
          <Button
            nativeButton={false}
            size="sm"
            render={
              <a
                href={appointment.googleMeetLink}
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            <VideoIcon data-icon="inline-start" aria-hidden />
            {t("list.joinLink")}
          </Button>
        ) : null}
        {appointment.status !== "cancelled" ? (
          <CopyManageLinkButton appointmentId={appointment.id} />
        ) : null}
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

function RangeList({
  range,
  statusFilter,
}: {
  range: Range;
  statusFilter: StatusFilter;
}) {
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
  const { matches } = useCalendarScope();
  const [expanded, setExpanded] = useState(false);
  const visibleAppointments = appointments.filter(
    (appointment) =>
      matches(appointment) &&
      (statusFilter === "all" || appointment.status === statusFilter),
  );
  const remaining =
    range === "upcoming"
      ? visibleAppointments.slice(UPCOMING_PREVIEW_COUNT)
      : [];
  const shownAppointments =
    range === "upcoming"
      ? visibleAppointments.slice(0, UPCOMING_PREVIEW_COUNT)
      : visibleAppointments;
  const markStaleRemoteEvent = (id: string) =>
    setStaleRemoteEvents((previous) => new Set(previous).add(id));

  if (visibleAppointments.length === 0) {
    if (!status.connected && statusFilter === "all") {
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
            {statusFilter !== "all"
              ? t("list.noStatusMatches")
              : range === "upcoming"
                ? t("list.emptyUpcoming")
                : t("list.emptyPast")}
          </EmptyTitle>
          {statusFilter === "all" ? (
            <EmptyDescription>
              {range === "upcoming"
                ? t("list.emptyUpcomingHint")
                : t("list.emptyPastHint")}
            </EmptyDescription>
          ) : null}
        </EmptyHeader>
      </Empty>
    );
  }

  const renderAppointment = (appointment: OwnerAppointment) => (
    <AppointmentRow
      key={appointment.id}
      appointment={appointment}
      range={range}
      detailed
      timezone={timezone}
      staleRemoteEvent={staleRemoteEvents.has(appointment.id)}
      onStaleRemoteEvent={markStaleRemoteEvent}
    />
  );

  return (
    <div
      className={cn(
        "flex flex-col gap-3 px-4 pb-4 md:px-5 md:pb-5",
        range === "upcoming" && "pt-4 md:pt-5",
      )}
    >
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {shownAppointments.map(renderAppointment)}
      </ul>
      {remaining.length > 0 ? (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            aria-controls="more-upcoming-appointments"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {t(
              expanded
                ? "list.hideMoreAppointments"
                : "list.showMoreAppointments",
              { count: remaining.length },
            )}
            <ChevronDownIcon
              data-icon="inline-end"
              className={cn(
                "transition-transform motion-reduce:transition-none",
                expanded && "rotate-180",
              )}
              aria-hidden
            />
          </Button>
          <ul
            id="more-upcoming-appointments"
            hidden={!expanded}
            className="divide-y overflow-hidden rounded-xl border bg-card"
          >
            {expanded ? remaining.map(renderAppointment) : null}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function PastAppointments({ statusFilter }: { statusFilter: StatusFilter }) {
  const t = useTranslations("appointments");
  const {
    data: { appointments },
  } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "past" },
    }),
  );

  const { matches } = useCalendarScope();
  const count = appointments.filter(
    (appointment) =>
      matches(appointment) &&
      (statusFilter === "all" || appointment.status === statusFilter),
  ).length;
  if (count === 0) return null;

  return (
    <details className="group/past border-t border-foreground/10">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 text-sm font-medium hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:px-6 [&::-webkit-details-marker]:hidden">
        {t("list.pastAppointments")}
        <span className="flex shrink-0 items-center gap-2">
          <Badge variant="outline" className="tabular-nums">
            {count}
          </Badge>
          <ChevronDownIcon
            aria-hidden
            className="size-4 text-muted-foreground transition-transform group-open/past:rotate-180 motion-reduce:transition-none"
          />
        </span>
      </summary>
      <RangeList range="past" statusFilter={statusFilter} />
    </details>
  );
}

function TodayMeetingSummary() {
  const t = useTranslations("appointments");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const { matches } = useCalendarScope();
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  const { data: upcoming } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "upcoming" },
    }),
  );
  const { data: past } = useSuspenseQuery(
    orpc.appointments.listAppointments.queryOptions({
      input: { range: "past" },
    }),
  );
  const timeZone = settings.schedule.timezone;
  const today = dateKeyAtInstant(now.toISOString(), timeZone);
  const firstMeeting = [...upcoming.appointments, ...past.appointments]
    .filter(
      (appointment) =>
        appointment.status !== "cancelled" &&
        matches(appointment) &&
        dateKeyAtInstant(appointment.start, timeZone) === today,
    )
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];

  return (
    <p
      role="status"
      className="flex items-center gap-2 border-b bg-muted/40 px-4 py-3 text-sm text-muted-foreground md:px-5"
    >
      <CalendarClockIcon className="size-4 shrink-0" aria-hidden />
      {firstMeeting
        ? t("list.firstMeetingToday", {
            time: format.dateTime(new Date(firstMeeting.start), {
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23",
              timeZone,
            }),
          })
        : t("list.noMeetingToday")}
    </p>
  );
}

/** Appointment list or calendar workspace; past bookings stay in a disclosure. */
export function AppointmentsSection({
  view,
  onViewChange,
  renderCalendar,
}: {
  view: AppointmentView;
  onViewChange: (view: AppointmentView) => void;
  renderCalendar: (viewControls: ReactNode) => ReactNode;
}) {
  const t = useTranslations("appointments");
  const views: readonly AppointmentView[] = ["list", "day", "week", "month"];
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const statusLabel = (status: StatusFilter) =>
    status === "all" ? t("list.allStatuses") : t(`status.${status}`);
  const viewLabels: Record<AppointmentView, string> = {
    list: t("list.viewList"),
    day: t("list.viewDay"),
    week: t("list.viewWeek"),
    month: t("list.viewMonth"),
  };

  const viewControls = (
    <div
      role="group"
      aria-label={t("list.viewLabel")}
      className="inline-flex max-w-full items-center gap-0.5 rounded-lg bg-muted p-1"
    >
      {views.map((option) => (
        <Button
          key={option}
          type="button"
          size="sm"
          variant={view === option ? "default" : "ghost"}
          aria-pressed={view === option}
          onClick={() => onViewChange(option)}
          className="min-w-0 px-2.5"
        >
          {viewLabels[option]}
        </Button>
      ))}
    </div>
  );

  return (
    <section
      id="appointments"
      aria-label={t("list.schedule")}
      className="@container min-w-0 overflow-hidden rounded-xl border bg-card"
    >
      {view === "list" ? (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 md:px-5">
            <h2 className="text-base font-semibold">{t("list.schedule")}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={statusFilter}
                onValueChange={(value) => {
                  if (value !== null) setStatusFilter(value);
                }}
              >
                <SelectTrigger
                  aria-label={t("list.filterStatus")}
                  className="min-w-28"
                >
                  <SelectValue>{statusLabel(statusFilter)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {STATUS_FILTERS.map((status) => (
                    <SelectItem key={status} value={status}>
                      {statusLabel(status)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {viewControls}
            </div>
          </header>
          <TodayMeetingSummary />
          <RangeList
            key={statusFilter}
            range="upcoming"
            statusFilter={statusFilter}
          />
          <PastAppointments statusFilter={statusFilter} />
        </>
      ) : (
        renderCalendar(viewControls)
      )}
    </section>
  );
}
