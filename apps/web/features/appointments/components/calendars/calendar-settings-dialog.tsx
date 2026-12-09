"use client";

import {
  WORKSPACE_CALENDAR_COLORS,
  WORKSPACE_CALENDAR_NAME_MAX,
  type AppointmentType,
  type WorkspaceCalendar,
} from "@systemcraft/shared";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { ExternalLinkIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Checkbox,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@systemcraft/design-system/components";
import { buttonVariants } from "@systemcraft/design-system/ui/button";
import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";
import { CALENDAR_WIDGETS_ROUTE } from "@/features/calendar-widgets";
import { Link } from "@/i18n/navigation";
import { orpc } from "@/lib/orpc/client";
import { upcomingAppointmentCount } from "./calendar-errors";
import { CalendarHours } from "./calendar-hours";
import { CalendarDot } from "./calendar-scope";

function SettingsSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3 px-5 py-5 sm:px-6">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint ? (
          <p className="text-[13px] text-muted-foreground">{hint}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function SettingRow({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-[13px] text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

const DEFAULT_MAILBOX = "__default__";

/** Which mailbox sends this calendar's confirmation, reminder and cancellation emails. */
function BookingEmailMailbox({
  calendar,
  mailboxes,
  loading,
  onChange,
}: {
  calendar: WorkspaceCalendar;
  mailboxes: readonly {
    id: string;
    address: string;
    status: string;
    isDefault: boolean;
  }[];
  loading: boolean;
  onChange: (mailboxId: string | null) => void;
}) {
  const t = useTranslations("appointments");
  const labelId = useId();
  const hintId = useId();
  const usable = mailboxes.filter((mailbox) => mailbox.status === "connected");
  const fallback = usable.find((mailbox) => mailbox.isDefault);
  const items = [
    {
      value: DEFAULT_MAILBOX,
      label: fallback
        ? t("calendars.bookingEmailsDefault", { address: fallback.address })
        : t("calendars.bookingEmailsNone"),
    },
    ...mailboxes
      .filter(
        (mailbox) =>
          mailbox.status === "connected" || mailbox.id === calendar.mailboxId,
      )
      .map((mailbox) => ({ value: mailbox.id, label: mailbox.address })),
  ];
  const chosen = mailboxes.find((mailbox) => mailbox.id === calendar.mailboxId);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={labelId}>{t("calendars.bookingEmails")}</Label>
      <Select
        value={calendar.mailboxId ?? DEFAULT_MAILBOX}
        items={items}
        disabled={loading}
        onValueChange={(next) =>
          next && onChange(next === DEFAULT_MAILBOX ? null : next)
        }
      >
        <SelectTrigger
          id={labelId}
          aria-describedby={hintId}
          className="w-full"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p id={hintId} className="text-[13px] text-muted-foreground">
        {chosen && chosen.status !== "connected"
          ? t("calendars.bookingEmailsUnavailable")
          : usable.length === 0
            ? t("calendars.bookingEmailsNoMailbox")
            : t("calendars.bookingEmailsHint")}
      </p>
    </div>
  );
}

function CalendarAppointmentTypes({
  calendar,
  types,
  defaultCalendarId,
}: {
  calendar: WorkspaceCalendar;
  types: readonly AppointmentType[];
  defaultCalendarId: string | undefined;
}) {
  const t = useTranslations("appointments");
  const id = useId();
  const queryClient = useQueryClient();
  const assign = useMutation(
    orpc.appointments.updateType.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: orpc.appointments.listTypes.queryKey(),
        }),
      onError: () => toast.error(t("calendars.typeAssignFailed")),
    }),
  );

  return (
    <SettingsSection
      title={t("calendars.typesItTakes")}
      hint={t("calendars.typesHint")}
    >
      {types.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          {t("calendars.noTypes")}
        </p>
      ) : (
        <ul className="grid gap-2 @sm:grid-cols-2 @2xl:grid-cols-3">
          {types.map((type) => {
            const inputId = `${id}-${type.id}`;
            const books =
              (type.calendarId ?? defaultCalendarId) === calendar.id;
            const lockedOnDefault = books && calendar.isDefault;

            return (
              <li
                key={type.id}
                className="flex min-w-0 items-start gap-3 rounded-lg border px-3 py-2.5"
              >
                <Checkbox
                  id={inputId}
                  checked={books}
                  disabled={lockedOnDefault || assign.isPending}
                  aria-describedby={`${inputId}-duration`}
                  title={
                    lockedOnDefault ? t("calendars.typeOnDefault") : undefined
                  }
                  onCheckedChange={(checked) =>
                    assign.mutate({
                      id: type.id,
                      title: type.title,
                      durationMinutes: type.durationMinutes,
                      meetingType: type.meetingType,
                      location: type.location,
                      calendarId: checked ? calendar.id : null,
                    })
                  }
                  className="mt-0.5 after:inset-0"
                />
                <div className="min-w-0">
                  <Label htmlFor={inputId} className="block wrap-anywhere">
                    {type.title}
                  </Label>
                  <p
                    id={`${inputId}-duration`}
                    className="mt-0.5 text-[13px] text-muted-foreground"
                  >
                    {t("types.minutes", { count: type.durationMinutes })}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </SettingsSection>
  );
}

export function CalendarSettingsDialog({
  calendar,
  onRemoved,
}: {
  calendar: WorkspaceCalendar;
  onRemoved: () => void;
}) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const listKey = orpc.workspaceCalendars.list.queryKey();
  const [name, setName] = useState(calendar.name);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const { data: calendars } = useSuspenseQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );
  const {
    data: { types },
  } = useSuspenseQuery(orpc.appointments.listTypes.queryOptions());
  const {
    data: { bookingId },
  } = useSuspenseQuery(orpc.calendarConnection.getStatus.queryOptions());
  const assignable = types.filter((type) => type.status !== "archived");
  const alwaysBlocks =
    calendar.isDefault ||
    assignable.some((type) => type.calendarId === calendar.id);
  const mailboxes = useQuery({
    ...orpc.mailboxes.list.queryOptions(),
    enabled: !calendar.readOnly,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: listKey });
  const update = useMutation(
    orpc.workspaceCalendars.update.mutationOptions({
      onSuccess: refresh,
      onError: () => toast.error(t("calendars.saveFailed")),
    }),
  );
  const remove = useMutation(
    orpc.workspaceCalendars.remove.mutationOptions({
      onSuccess: async () => {
        await refresh();
        onRemoved();
      },
      onError: (error) => {
        const count = upcomingAppointmentCount(error);
        toast.error(
          count === null
            ? t("calendars.removeFailed")
            : t("calendars.hasAppointments", { count }),
        );
      },
    }),
  );

  const trimmed = name.trim();
  const nameChanged = trimmed !== calendar.name && trimmed.length > 0;
  const saving = update.isPending || remove.isPending;

  return (
    <DialogContent className="@container flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-3xl">
      <DialogHeader className="border-b px-5 pe-12 pt-5 pb-4 sm:px-6 sm:pe-14">
        <DialogTitle className="flex items-center gap-2.5 text-lg wrap-anywhere">
          <CalendarDot color={calendar.color} />
          {calendar.name}
        </DialogTitle>
        <DialogDescription>
          <span className="flex flex-wrap items-center gap-1.5">
            <CalendarProviderIcon
              provider={calendar.provider}
              className="size-3.5"
            />
            {t(`calendars.provider.${calendar.provider}`)}
            {calendar.timezone ? ` · ${calendar.timezone}` : null}
            {calendar.readOnly ? ` · ${t("calendars.readOnlyBadge")}` : null}
          </span>
        </DialogDescription>
      </DialogHeader>

      <div className="min-h-0 divide-y overflow-y-auto overscroll-contain">
        <SettingsSection title={t("calendars.nameAndColor")}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`calendar-name-${calendar.id}`}>
              {t("calendars.name")}
            </Label>
            <div className="flex gap-2">
              <Input
                id={`calendar-name-${calendar.id}`}
                value={name}
                maxLength={WORKSPACE_CALENDAR_NAME_MAX}
                onChange={(event) => setName(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={!nameChanged || saving}
                onClick={() =>
                  update.mutate({ calendarId: calendar.id, name: trimmed })
                }
              >
                {t("calendars.saveName")}
              </Button>
            </div>
          </div>

          <div
            role="group"
            aria-label={t("calendars.color")}
            className="flex flex-wrap items-center gap-2"
          >
            {WORKSPACE_CALENDAR_COLORS.map((color, index) => (
              <button
                key={color}
                type="button"
                aria-label={t("calendars.colorOption", { number: index + 1 })}
                aria-pressed={calendar.color === color}
                disabled={saving}
                onClick={() =>
                  update.mutate({ calendarId: calendar.id, color })
                }
                className="size-7 rounded-full ring-offset-2 ring-offset-popover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:ring-2 aria-pressed:ring-foreground"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </SettingsSection>

        <SettingsSection title={t("calendars.whatItDoes")}>
          <div className="-my-3 divide-y">
            <SettingRow
              title={t("calendars.showInSchedule")}
              hint={t("calendars.showInScheduleHint")}
            >
              <Switch
                checked={calendar.showInSchedule}
                disabled={saving}
                aria-label={t("calendars.showInSchedule")}
                onCheckedChange={(checked) =>
                  update.mutate({
                    calendarId: calendar.id,
                    showInSchedule: checked,
                  })
                }
              />
            </SettingRow>
            <SettingRow
              title={t("calendars.blocksBusy")}
              hint={t(
                alwaysBlocks
                  ? "calendars.blocksBusyAlways"
                  : "calendars.blocksBusyHint",
              )}
            >
              <Switch
                checked={calendar.blocksBusy || alwaysBlocks}
                disabled={saving || alwaysBlocks}
                aria-label={t("calendars.blocksBusy")}
                onCheckedChange={(checked) =>
                  update.mutate({
                    calendarId: calendar.id,
                    blocksBusy: checked,
                  })
                }
              />
            </SettingRow>
            <SettingRow
              title={t("calendars.receivesBookings")}
              hint={
                calendar.readOnly
                  ? t("calendars.readOnly")
                  : calendar.isDefault
                    ? t("calendars.isDefaultHint")
                    : t("calendars.makeDefaultHint")
              }
            >
              <Switch
                checked={calendar.isDefault}
                disabled={saving || calendar.isDefault || calendar.readOnly}
                aria-label={t("calendars.receivesBookings")}
                onCheckedChange={(checked) => {
                  if (checked) {
                    update.mutate({ calendarId: calendar.id, isDefault: true });
                  }
                }}
              />
            </SettingRow>
          </div>
        </SettingsSection>

        {calendar.readOnly ? null : (
          <>
            <SettingsSection title={t("calendars.bookingHours")}>
              <CalendarHours calendar={calendar} />
            </SettingsSection>
            <CalendarAppointmentTypes
              calendar={calendar}
              types={assignable}
              defaultCalendarId={calendars.find((entry) => entry.isDefault)?.id}
            />
            <div className="px-5 py-5 sm:px-6">
              <BookingEmailMailbox
                calendar={calendar}
                mailboxes={mailboxes.data?.items ?? []}
                loading={mailboxes.isPending || saving}
                onChange={(mailboxId) =>
                  update.mutate({ calendarId: calendar.id, mailboxId })
                }
              />
            </div>
          </>
        )}

        <SettingsSection
          title={t("calendars.widgetsTitle")}
          hint={t("calendars.widgetsHint")}
        >
          <Link
            href={CALENDAR_WIDGETS_ROUTE}
            className={buttonVariants({
              variant: "outline",
              className: "self-start",
            })}
          >
            {t("calendars.createWidget")}
          </Link>
        </SettingsSection>
        {bookingId ? (
          <SettingsSection
            title={t("connect.publicBooking")}
            hint={t("calendars.publicBookingHint")}
          >
            <a
              href={`/book/${bookingId}`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({
                variant: "outline",
                className: "self-start",
              })}
            >
              {t("connect.openPublicBooking")}
              <ExternalLinkIcon data-icon="inline-end" aria-hidden />
            </a>
          </SettingsSection>
        ) : null}
      </div>

      <DialogFooter className="m-0 shrink-0 flex-row flex-wrap items-center justify-between bg-transparent px-5 sm:justify-between sm:px-6">
        <p className="text-[13px] text-muted-foreground">
          {t("calendars.savesAsYouGo")}
        </p>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {confirmingRemove ? (
            <>
              <span className="text-[13px] text-muted-foreground">
                {t("calendars.removeConfirm")}
              </span>
              <Button
                type="button"
                variant="destructive"
                disabled={saving}
                onClick={() => remove.mutate({ calendarId: calendar.id })}
              >
                {t("calendars.remove")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={remove.isPending}
                onClick={() => setConfirmingRemove(false)}
              >
                {t("common.cancel")}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setConfirmingRemove(true)}
            >
              {t("calendars.remove")}
            </Button>
          )}
          <DialogClose render={<Button type="button" variant="outline" />}>
            {t("calendars.done")}
          </DialogClose>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}
