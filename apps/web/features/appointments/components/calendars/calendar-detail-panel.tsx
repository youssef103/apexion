"use client";

import {
  WORKSPACE_CALENDAR_COLORS,
  WORKSPACE_CALENDAR_NAME_MAX,
  type WorkspaceCalendar,
} from "@systemcraft/shared";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Checkbox,
  Input,
  Label,
} from "@systemcraft/design-system/components";
import { Link } from "@/i18n/navigation";
import { CALENDAR_WIDGETS_ROUTE } from "@/features/calendar-widgets";
import { orpc } from "@/lib/orpc/client";
import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";
import { upcomingAppointmentCount } from "./calendar-errors";
import { CalendarHours } from "./calendar-hours";
import { CalendarDot } from "./calendar-scope";

function PanelSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-4 border-t px-5 py-5 first:border-t-0 sm:px-6">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint ? (
          <p className="text-[13px] text-muted-foreground">{hint}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function ToggleRow({
  title,
  hint,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-describedby={`${id}-hint`}
        className="mt-0.5 after:inset-0"
      />
      <div className="min-w-0">
        <Label htmlFor={id} className="cursor-pointer text-sm">
          {title}
        </Label>
        <p id={`${id}-hint`} className="mt-1 text-[13px] text-muted-foreground">
          {hint}
        </p>
      </div>
    </div>
  );
}

/** Everything one calendar does, edited in place; changes save as you go. */
export function CalendarDetailPanel({
  calendar,
  onRemoved,
}: {
  calendar: WorkspaceCalendar;
  onRemoved: () => void;
}) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: orpc.workspaceCalendars.list.queryKey(),
    });
  const [name, setName] = useState(calendar.name);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const {
    data: { types },
  } = useSuspenseQuery(orpc.appointments.listTypes.queryOptions());
  const { data: calendars } = useSuspenseQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );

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
  const defaultId = calendars.find((entry) => entry.isDefault)?.id ?? null;
  const assignable = types.filter((type) => type.status !== "archived");
  // Bookings read this calendar's busy time whatever the toggle says.
  const alwaysBlocks =
    calendar.isDefault ||
    assignable.some((type) => type.calendarId === calendar.id);
  const assign = useMutation(
    orpc.appointments.updateType.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: orpc.appointments.listTypes.queryKey(),
        }),
      onError: () => toast.error(t("calendars.typeAssignFailed")),
    }),
  );
  const id = `calendar-name-${calendar.id}`;

  return (
    <div className="@container flex min-w-0 flex-col rounded-xl border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <CalendarDot color={calendar.color} className="size-3" />
          <div className="flex min-w-0 flex-col">
            <h2 className="text-lg font-semibold wrap-anywhere">
              {calendar.name}
            </h2>
            <p className="flex items-start gap-1.5 text-[13px] wrap-anywhere text-muted-foreground">
              <CalendarProviderIcon
                provider={calendar.provider}
                className="mt-0.5 size-3.5"
              />
              <span>
                {t(`calendars.provider.${calendar.provider}`)} ·{" "}
                {calendar.externalId}
              </span>
            </p>
          </div>
        </div>
        <Badge
          variant={calendar.readOnly ? "secondary" : "outline"}
          className={
            calendar.readOnly
              ? undefined
              : "border-transparent bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
          }
        >
          {calendar.readOnly
            ? t("calendars.readOnlyBadge")
            : t("connect.connected")}
        </Badge>
      </header>

      <PanelSection title={t("calendars.nameAndColor")}>
        <div className="grid items-end gap-3 @xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor={id}>{t("calendars.name")}</Label>
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (nameChanged && !update.isPending)
                  update.mutate({ calendarId: calendar.id, name: trimmed });
              }}
            >
              <Input
                id={id}
                value={name}
                maxLength={WORKSPACE_CALENDAR_NAME_MAX}
                onChange={(event) => setName(event.target.value)}
              />
              <Button
                type="submit"
                variant="outline"
                disabled={!nameChanged || update.isPending}
              >
                {t("calendars.saveName")}
              </Button>
            </form>
          </div>
          {calendar.timezone ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor={`${id}-timezone`}>{t("settings.timeZone")}</Label>
              <Input id={`${id}-timezone`} readOnly value={calendar.timezone} />
            </div>
          ) : null}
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
              onClick={() => update.mutate({ calendarId: calendar.id, color })}
              disabled={update.isPending}
              className="size-7 rounded-full ring-offset-2 ring-offset-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:ring-2 aria-pressed:ring-foreground"
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </PanelSection>

      <PanelSection title={t("calendars.whatItDoes")}>
        <div className="flex flex-col gap-4">
          <ToggleRow
            title={t("calendars.showInSchedule")}
            hint={t("calendars.showInScheduleHint")}
            checked={calendar.showInSchedule}
            onChange={(checked) =>
              update.mutate({
                calendarId: calendar.id,
                showInSchedule: checked,
              })
            }
          />
          <ToggleRow
            title={t("calendars.blocksBusy")}
            hint={
              alwaysBlocks
                ? t("calendars.blocksBusyAlways")
                : t("calendars.blocksBusyHint")
            }
            checked={calendar.blocksBusy || alwaysBlocks}
            disabled={alwaysBlocks}
            onChange={(checked) =>
              update.mutate({ calendarId: calendar.id, blocksBusy: checked })
            }
          />
          <ToggleRow
            title={t("calendars.receivesBookings")}
            hint={
              calendar.readOnly
                ? t("calendars.readOnly")
                : calendar.isDefault
                  ? t("calendars.isDefaultHint")
                  : t("calendars.makeDefaultHint")
            }
            checked={calendar.isDefault}
            disabled={calendar.isDefault || calendar.readOnly}
            onChange={(checked) => {
              if (checked) {
                update.mutate({ calendarId: calendar.id, isDefault: true });
              }
            }}
          />
        </div>
      </PanelSection>

      <PanelSection title={t("calendars.bookingHours")}>
        <CalendarHours calendar={calendar} />
      </PanelSection>

      <PanelSection
        title={t("calendars.typesItTakes")}
        hint={t("calendars.typesHint")}
      >
        {assignable.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t("calendars.noTypes")}
          </p>
        ) : (
          <ul className="grid gap-2 @sm:grid-cols-2 @2xl:grid-cols-3">
            {assignable.map((type) => {
              const books = (type.calendarId ?? defaultId) === calendar.id;
              const lockedOnDefault =
                books && type.calendarId === null && calendar.isDefault;
              return (
                <li key={type.id}>
                  <div className="flex h-full items-start gap-3 rounded-lg border px-3 py-2.5">
                    <Checkbox
                      id={`${id}-type-${type.id}`}
                      checked={books}
                      disabled={
                        calendar.readOnly || lockedOnDefault || assign.isPending
                      }
                      title={
                        lockedOnDefault
                          ? t("calendars.typeOnDefault")
                          : undefined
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
                    <Label
                      htmlFor={`${id}-type-${type.id}`}
                      className="block min-w-0 cursor-pointer"
                    >
                      <span className="block text-sm wrap-anywhere">
                        {type.title}
                      </span>
                      <span className="mt-0.5 block text-[13px] font-normal text-muted-foreground">
                        {t("types.minutes", { count: type.durationMinutes })}
                      </span>
                    </Label>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </PanelSection>

      <PanelSection
        title={t("calendars.widgetsTitle")}
        hint={t("calendars.widgetsHint")}
      >
        <Link
          href={CALENDAR_WIDGETS_ROUTE}
          className="inline-flex h-8 items-center self-start rounded-lg border px-3 text-sm font-medium hover:bg-muted"
        >
          {t("calendars.createWidget")}
        </Link>
      </PanelSection>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 sm:px-6">
        <p className="text-[13px] text-muted-foreground">
          {t("calendars.savesAsYouGo")}
        </p>
        {confirmingRemove ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-muted-foreground">
              {t("calendars.removeConfirm")}
            </span>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate({ calendarId: calendar.id })}
            >
              {t("calendars.remove")}
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setConfirmingRemove(true)}
          >
            {t("calendars.remove")}
          </Button>
        )}
      </footer>
    </div>
  );
}
