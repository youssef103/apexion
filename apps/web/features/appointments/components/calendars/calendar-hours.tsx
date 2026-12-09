"use client";

import {
  type BookingSettings,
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
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import {
  BookingScheduleDialog,
  DayRows,
  HORIZON_DAY_CHOICES,
  NOTICE_MINUTE_CHOICES,
  daysAreValid,
  noticeLabel,
  useTimezoneChoices,
} from "../appointments/booking-settings";

type Day = { open: string; close: string };

function toDays(settings: BookingSettings): Day[] {
  return Array.from({ length: 7 }, (_, day) => {
    const interval = settings.schedule.intervals.find(
      (entry) => entry.day === day,
    );
    return { open: interval?.open ?? "", close: interval?.close ?? "" };
  });
}

function RadioRow({
  id,
  name,
  checked,
  disabled,
  onChange,
  title,
  hint,
}: {
  id: string;
  name: string;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        onChange={onChange}
        className="mt-1 size-4 accent-foreground"
      />
      <div>
        <Label htmlFor={id} className="cursor-pointer text-sm">
          {title}
        </Label>
        <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
          {hint}
        </p>
      </div>
    </div>
  );
}

function CustomHoursEditor({
  calendar,
  initial,
}: {
  calendar: WorkspaceCalendar;
  initial: BookingSettings;
}) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const [days, setDays] = useState<Day[]>(() => toDays(initial));
  const [timezone, setTimezone] = useState(initial.schedule.timezone);
  const [horizonDays, setHorizonDays] = useState(initial.horizonDays);
  const [minNoticeMinutes, setMinNoticeMinutes] = useState(
    initial.minNoticeMinutes,
  );
  const zones = useTimezoneChoices(timezone);
  const valid = daysAreValid(days);

  const save = useMutation(
    orpc.workspaceCalendars.update.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: orpc.workspaceCalendars.list.queryKey(),
        });
        toast.success(t("calendars.hoursSaved"));
      },
      onError: () => toast.error(t("calendars.saveFailed")),
    }),
  );

  const setDay = (day: number, patch: Partial<Day>) =>
    setDays((current) =>
      current.map((row, index) => (index === day ? { ...row, ...patch } : row)),
    );

  return (
    <div className="flex flex-col gap-4 rounded-lg border px-4 py-4">
      <DayRows
        days={days}
        disabled={save.isPending}
        valid={valid}
        onOpen={(day, value) => setDay(day, { open: value })}
        onClose={(day, value) => setDay(day, { close: value })}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${calendar.id}-tz`}>{t("settings.timeZone")}</Label>
          <Select
            value={timezone}
            onValueChange={(value) => value && setTimezone(value)}
          >
            <SelectTrigger id={`${calendar.id}-tz`}>
              <span className="truncate">{timezone}</span>
            </SelectTrigger>
            <SelectContent>
              {zones.map((zone) => (
                <SelectItem key={zone} value={zone}>
                  {zone}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${calendar.id}-window`}>
            {t("screen.bookingWindow")}
          </Label>
          <Select
            value={String(horizonDays)}
            onValueChange={(value) => value && setHorizonDays(Number(value))}
          >
            <SelectTrigger id={`${calendar.id}-window`}>
              <span>{t("screen.days", { count: horizonDays })}</span>
            </SelectTrigger>
            <SelectContent>
              {(HORIZON_DAY_CHOICES.includes(
                horizonDays as (typeof HORIZON_DAY_CHOICES)[number],
              )
                ? [...HORIZON_DAY_CHOICES]
                : [...HORIZON_DAY_CHOICES, horizonDays]
              ).map((choice) => (
                <SelectItem key={choice} value={String(choice)}>
                  {t("screen.days", { count: choice })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${calendar.id}-notice`}>
            {t("settings.minimumNotice")}
          </Label>
          <Select
            value={String(minNoticeMinutes)}
            onValueChange={(value) =>
              value && setMinNoticeMinutes(Number(value))
            }
          >
            <SelectTrigger id={`${calendar.id}-notice`}>
              <span>{noticeLabel(minNoticeMinutes, t)}</span>
            </SelectTrigger>
            <SelectContent>
              {(NOTICE_MINUTE_CHOICES.includes(
                minNoticeMinutes as (typeof NOTICE_MINUTE_CHOICES)[number],
              )
                ? [...NOTICE_MINUTE_CHOICES]
                : [...NOTICE_MINUTE_CHOICES, minNoticeMinutes]
              ).map((choice) => (
                <SelectItem key={choice} value={String(choice)}>
                  {noticeLabel(choice, t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Button
        type="button"
        className="self-start"
        disabled={!valid || save.isPending}
        onClick={() =>
          save.mutate({
            calendarId: calendar.id,
            bookingSettings: {
              schedule: {
                timezone,
                intervals: days.flatMap((row, day) =>
                  row.open && row.close
                    ? [{ day, open: row.open, close: row.close }]
                    : [],
                ),
              },
              horizonDays,
              minNoticeMinutes,
            },
          })
        }
      >
        {t("calendars.saveHours")}
      </Button>
    </div>
  );
}

/** Shared workspace hours, or this calendar's own. */
export function CalendarHours({ calendar }: { calendar: WorkspaceCalendar }) {
  const t = useTranslations("appointments");
  const id = useId();
  const queryClient = useQueryClient();
  const { data: shared } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  const [custom, setCustom] = useState(calendar.bookingSettings !== null);

  const useShared = useMutation(
    orpc.workspaceCalendars.update.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: orpc.workspaceCalendars.list.queryKey(),
        }),
      onError: () => toast.error(t("calendars.saveFailed")),
    }),
  );

  return (
    <div className="flex flex-col gap-3">
      <div
        role="radiogroup"
        aria-label={t("calendars.hours")}
        className="flex flex-col gap-3"
      >
        <RadioRow
          id={`${id}-shared`}
          name={id}
          checked={!custom}
          disabled={useShared.isPending}
          title={t("calendars.sharedSchedule")}
          hint={t("calendars.sharedScheduleHint")}
          onChange={() => {
            if (calendar.bookingSettings === null) {
              setCustom(false);
              return;
            }
            // Only switch once the server has dropped the custom hours.
            useShared.mutate(
              { calendarId: calendar.id, bookingSettings: null },
              { onSuccess: () => setCustom(false) },
            );
          }}
        />
        <RadioRow
          id={`${id}-custom`}
          name={id}
          checked={custom}
          disabled={useShared.isPending}
          title={t("calendars.customHours")}
          hint={t("calendars.customHoursHint", { name: calendar.name })}
          onChange={() => setCustom(true)}
        />
      </div>
      {custom ? (
        <CustomHoursEditor
          calendar={calendar}
          initial={calendar.bookingSettings ?? shared}
        />
      ) : (
        <BookingScheduleDialog />
      )}
    </div>
  );
}
