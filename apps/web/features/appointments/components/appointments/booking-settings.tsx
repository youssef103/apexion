"use client";

import {
  bookingSettingsSchema,
  type BookingSettings,
  type WorkspaceCalendar,
  timeZoneSchema,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CheckIcon, Loader2Icon } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FieldError,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { SettingsRow } from "@/components/dashboard/settings-section";
import { client, orpc } from "@/lib/orpc/client";
import { useCalendarScope } from "../calendars/calendar-scope";
import {
  allTimezones,
  browserTimezone,
  includeZone,
  noopSubscribe,
  noZones,
} from "./format";
import { cn } from "@/lib/utils";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** How far ahead the widget offers appointments. */
export const HORIZON_DAY_CHOICES = [7, 14, 30, 60, 90] as const;

/** How soon before a slot a visitor may still book it. */
export const NOTICE_MINUTE_CHOICES = [
  0, 60, 120, 240, 720, 1440, 2880, 10080,
] as const;

/**
 * The form reads times as strings (empty means closed) and the two windows
 * as Select strings; the shared schema still judges every saved value.
 */
const settingsFormSchema = z.object({
  timezone: timeZoneSchema,
  days: z.array(z.object({ open: z.string(), close: z.string() })),
  horizonDays: z
    .string()
    .transform(Number)
    .pipe(bookingSettingsSchema.shape.horizonDays),
  minNoticeMinutes: z
    .string()
    .transform(Number)
    .pipe(bookingSettingsSchema.shape.minNoticeMinutes),
});

type SettingsFormValues = z.output<typeof settingsFormSchema>;
type SettingsFormInput = z.input<typeof settingsFormSchema>;
type SettingsForm = UseFormReturn<
  SettingsFormInput,
  unknown,
  SettingsFormValues
>;

function formValuesFromSettings(settings: BookingSettings): SettingsFormInput {
  return {
    timezone: settings.schedule.timezone,
    days: Array.from({ length: 7 }, (_, day) => {
      const interval = settings.schedule.intervals.find(
        (entry) => entry.day === day,
      );
      return { open: interval?.open ?? "", close: interval?.close ?? "" };
    }),
    horizonDays: String(settings.horizonDays),
    minNoticeMinutes: String(settings.minNoticeMinutes),
  };
}

function settingsFromForm(values: SettingsFormValues): BookingSettings {
  return {
    schedule: {
      timezone: values.timezone,
      intervals: values.days.flatMap((row, day) =>
        row.open && row.close
          ? [{ day, open: row.open, close: row.close }]
          : [],
      ),
    },
    horizonDays: values.horizonDays,
    minNoticeMinutes: values.minNoticeMinutes,
  };
}

/** Rows stay valid while each open day ends after it starts. */
export function daysAreValid(days: SettingsFormValues["days"]): boolean {
  return days.every(
    (row) =>
      (row.open === "" && row.close === "") ||
      (row.open !== "" && row.close !== "" && row.open < row.close),
  );
}

export function noticeLabel(
  minutes: number,
  t: ReturnType<typeof useTranslations>,
): string {
  if (minutes === 0) return t("settings.noMinimumNotice");
  if (minutes % 1440 === 0) {
    return t("settings.days", { count: minutes / 1440 });
  }
  if (minutes % 60 === 0) {
    return t("settings.hours", { count: minutes / 60 });
  }
  return t("settings.minutes", { count: minutes });
}

/** Choices plus whatever a workspace already saved, so nothing goes missing. */
function choicesWith<T extends string | number>(
  choices: readonly T[],
  current: T,
): T[] {
  return choices.includes(current) ? [...choices] : [...choices, current];
}

function useBookingForm(settings: BookingSettings) {
  const form = useForm<SettingsFormInput, unknown, SettingsFormValues>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: formValuesFromSettings(settings),
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const timezone = useWatch({ control: form.control, name: "timezone" });
  const days = useWatch({ control: form.control, name: "days" }) ?? [];
  const horizonDays =
    useWatch({ control: form.control, name: "horizonDays" }) ?? "30";
  const minNoticeMinutes =
    useWatch({ control: form.control, name: "minNoticeMinutes" }) ?? "1440";
  return {
    form,
    errors,
    isSubmitting,
    isDirty,
    timezone,
    days,
    horizonDays,
    minNoticeMinutes,
  };
}

/** The stored default suggests the browser's zone; saving makes it explicit. */
function useSuggestedTimezone(settings: BookingSettings, form: SettingsForm) {
  const suggested = useRef(false);
  useEffect(() => {
    if (suggested.current) return;
    suggested.current = true;
    if (
      settings.schedule.intervals.length === 0 &&
      settings.schedule.timezone === "UTC"
    ) {
      void form.setValue("timezone", browserTimezone(), { shouldDirty: true });
    }
  }, [form, settings]);
}

/** The zone list comes from the browser, so it renders empty on the server. */
export function useTimezoneChoices(timezone: string | undefined) {
  const browserZones = useSyncExternalStore(
    noopSubscribe,
    allTimezones,
    () => noZones,
  );
  return useMemo(
    () => includeZone(browserZones, timezone ?? browserTimezone()),
    [browserZones, timezone],
  );
}

function useBookingOptionLists(horizonDays: string, minNoticeMinutes: string) {
  const horizonChoices = useMemo(
    () => choicesWith(HORIZON_DAY_CHOICES, Number(horizonDays)),
    [horizonDays],
  );
  const noticeChoices = useMemo(
    () => choicesWith(NOTICE_MINUTE_CHOICES, Number(minNoticeMinutes)),
    [minNoticeMinutes],
  );
  return { horizonChoices, noticeChoices };
}

function useSaveBookingSettings(form: SettingsForm) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (values: SettingsFormValues) => {
      const [, saved] = await safe<BookingSettings>(
        client.appointments.updateSettings(settingsFromForm(values)),
      );
      if (!saved) throw new Error(t("settings.saveFailed"));
      return saved;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(orpc.appointments.getSettings.queryKey(), saved);
      form.reset(formValuesFromSettings(saved));
    },
  });
}

function DayRow({
  day,
  open,
  close,
  disabled,
  onOpen,
  onClose,
}: {
  day: number;
  open: string;
  close: string;
  disabled: boolean;
  onOpen: (value: string) => void;
  onClose: (value: string) => void;
}) {
  const t = useTranslations("appointments");
  const closed = open === "";
  return (
    <div className="grid grid-cols-[minmax(0,9rem)_auto_minmax(0,9rem)] items-center justify-start gap-2 py-2 first:pt-0 last:pb-0 @sm:grid-cols-[5.5rem_minmax(0,9rem)_auto_minmax(0,9rem)]">
      <span className="col-span-3 text-sm font-medium @sm:col-span-1">
        {t(`weekdays.${WEEKDAYS[day].toLowerCase()}`)}
      </span>
      <Input
        type="time"
        value={open}
        disabled={disabled}
        onChange={(event) => onOpen(event.target.value)}
        aria-label={t("settings.dayOpens", {
          day: t(`weekdays.${WEEKDAYS[day].toLowerCase()}`),
        })}
        className="w-full min-w-0"
      />
      <span className="text-sm text-muted-foreground">{t("settings.to")}</span>
      <Input
        type="time"
        value={close}
        disabled={disabled || closed}
        onChange={(event) => onClose(event.target.value)}
        aria-label={t("settings.dayCloses", {
          day: t(`weekdays.${WEEKDAYS[day].toLowerCase()}`),
        })}
        className="w-full min-w-0"
      />
      {closed ? (
        <span className="col-span-3 text-xs text-muted-foreground @sm:col-start-2">
          {t("settings.closed")}
        </span>
      ) : null}
    </div>
  );
}

export function DayRows({
  days,
  disabled,
  valid,
  onOpen,
  onClose,
}: {
  days: SettingsFormValues["days"];
  disabled: boolean;
  valid: boolean;
  onOpen: (day: number, value: string) => void;
  onClose: (day: number, value: string) => void;
}) {
  const t = useTranslations("appointments");
  return (
    <div className="@container flex flex-col divide-y divide-foreground/5">
      {WEEKDAYS.map((_, day) => (
        <DayRow
          key={day}
          day={day}
          open={days[day]?.open ?? ""}
          close={days[day]?.close ?? ""}
          disabled={disabled}
          onOpen={(value) => onOpen(day, value)}
          onClose={(value) => onClose(day, value)}
        />
      ))}
      {!valid ? (
        <p role="alert" className="text-sm text-destructive">
          {t("settings.invalidHours")}
        </p>
      ) : null}
    </div>
  );
}

function BookingSaveFooter({
  isSubmitting,
  isDirty,
  isError,
  isSuccess,
}: {
  isSubmitting: boolean;
  isDirty: boolean;
  isError: boolean;
  isSuccess: boolean;
}) {
  const t = useTranslations("appointments");
  return (
    <div className="flex items-center gap-3 p-4 md:p-5">
      <Button type="submit" disabled={isSubmitting || (!isDirty && !isError)}>
        {isSubmitting ? (
          <Loader2Icon
            className="animate-spin"
            data-icon="inline-start"
            aria-hidden
          />
        ) : isSuccess ? (
          <CheckIcon data-icon="inline-start" aria-hidden />
        ) : null}
        {t("settings.save")}
      </Button>
      {isError ? (
        <FieldError className="break-words">
          {t("settings.saveFailed")}
        </FieldError>
      ) : null}
      <p
        className={cn(
          "ml-auto text-xs text-muted-foreground",
          isSuccess && !isDirty ? "text-emerald-700 dark:text-emerald-300" : "",
        )}
        aria-live="polite"
      >
        {isDirty
          ? t("settings.unsavedChanges")
          : isSuccess
            ? t("settings.saved")
            : t("settings.visitorsBookFromSchedule")}
      </p>
    </div>
  );
}

/** The weekly schedule, booking window and minimum notice the widget books from. */
export function BookingSettingsSection({
  renderCalendarHours,
}: {
  renderCalendarHours?: (
    calendar: WorkspaceCalendar,
    editShared: () => void,
  ) => ReactNode;
}) {
  const t = useTranslations("appointments");
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  const [calendarId, setCalendarId] = useState<string | null>(null);
  const { calendars } = useCalendarScope();
  const writableCalendars = calendars.filter((calendar) => !calendar.readOnly);
  const selectedCalendar = writableCalendars.find(
    (calendar) => calendar.id === calendarId,
  );
  const selectedSettings = selectedCalendar?.bookingSettings ?? settings;
  const openDayCount = new Set(
    selectedSettings.schedule.intervals.map(({ day }) => day),
  ).size;
  const notice = selectedSettings.minNoticeMinutes;

  return (
    <section
      id="booking-schedule"
      aria-labelledby="booking-schedule-title"
      className="@container flex min-w-0 scroll-mt-6 flex-col rounded-xl border bg-card"
    >
      <div className="flex flex-col gap-3 p-5">
        <header className="flex flex-col gap-1">
          <h2 id="booking-schedule-title" className="text-base font-semibold">
            {t("settings.title")}
          </h2>
          <p className="text-[13px] text-muted-foreground">
            {t(
              renderCalendarHours
                ? "settings.calendarDescription"
                : "settings.description",
            )}
          </p>
        </header>
        <div>
          <p className="text-sm font-medium">
            {t("settings.daysOpen", {
              count: openDayCount,
              timezone: selectedSettings.schedule.timezone,
            })}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {t("settings.daysAhead", {
              count: selectedSettings.horizonDays,
            })}{" "}
            ·{" "}
            {notice === 0
              ? t("settings.noMinimumNotice")
              : t("screen.noticeDuration", {
                  duration: noticeLabel(notice, t),
                })}
          </p>
        </div>
        {renderCalendarHours ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="booking-schedule-calendar">
              {t("settings.scheduleFor")}
            </Label>
            <Select
              value={selectedCalendar?.id ?? "shared"}
              onValueChange={(value) => {
                setCalendarId(value === "shared" ? null : value);
              }}
              disabled={writableCalendars.length === 0}
            >
              <SelectTrigger id="booking-schedule-calendar" className="w-full">
                <SelectValue>
                  {selectedCalendar?.name ?? t("settings.sharedHours")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="shared">
                  {t("settings.sharedHours")}
                </SelectItem>
                {writableCalendars.map((calendar) => (
                  <SelectItem key={calendar.id} value={calendar.id}>
                    {calendar.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <BookingScheduleDialog calendarName={selectedCalendar?.name}>
          {selectedCalendar && renderCalendarHours ? (
            <div key={selectedCalendar.id} className="p-5">
              {renderCalendarHours(selectedCalendar, () => setCalendarId(null))}
            </div>
          ) : null}
        </BookingScheduleDialog>
      </div>
    </section>
  );
}

export function BookingScheduleDialog({
  calendarName,
  children,
}: {
  calendarName?: string;
  children?: ReactNode;
}) {
  const t = useTranslations("appointments");
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  const {
    form,
    errors,
    isSubmitting,
    isDirty,
    timezone,
    days,
    horizonDays,
    minNoticeMinutes,
  } = useBookingForm(settings);
  useSuggestedTimezone(settings, form);
  const zoneChoices = useTimezoneChoices(timezone);
  const { horizonChoices, noticeChoices } = useBookingOptionLists(
    horizonDays,
    minNoticeMinutes,
  );
  const save = useSaveBookingSettings(form);
  const scheduleValid = days.length === 7 && daysAreValid(days);
  const onSubmit = form.handleSubmit(async (values) => {
    if (!daysAreValid(values.days)) return;
    save.reset();
    await save.mutateAsync(values).catch(() => undefined);
  });

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button type="button" variant="outline" className="self-start" />
        }
      >
        {t("settings.editSchedule")}
      </DialogTrigger>
      <DialogContent className="@container max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-5 pe-12 pt-5 pb-4">
          <DialogTitle>{t("settings.editSchedule")}</DialogTitle>
          <DialogDescription>
            {calendarName ?? t("settings.sharedHours")}
          </DialogDescription>
        </DialogHeader>
        {children ?? (
          <form
            onSubmit={onSubmit}
            noValidate
            className="flex flex-col divide-y"
          >
            <SettingsRow
              label={t("settings.weeklySchedule")}
              description={t("settings.weeklyScheduleHint")}
            >
              <DayRows
                days={days}
                disabled={isSubmitting}
                valid={scheduleValid}
                onOpen={(day, value) =>
                  void form.setValue(`days.${day}.open`, value, {
                    shouldDirty: true,
                  })
                }
                onClose={(day, value) =>
                  void form.setValue(`days.${day}.close`, value, {
                    shouldDirty: true,
                  })
                }
              />
            </SettingsRow>
            <SettingsRow
              label={t("settings.timeZone")}
              htmlFor="booking-timezone"
              description={t("settings.timeZoneHint")}
            >
              <Select
                value={timezone ?? ""}
                onValueChange={(value) => {
                  if (value === null) return;
                  void form.setValue("timezone", value, {
                    shouldDirty: true,
                  });
                }}
              >
                <SelectTrigger
                  id="booking-timezone"
                  className="w-full max-w-sm"
                >
                  <span>{timezone ?? t("settings.pickTimeZone")}</span>
                </SelectTrigger>
                <SelectContent>
                  {zoneChoices.map((zone) => (
                    <SelectItem key={zone} value={zone}>
                      {zone}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError errors={[errors.timezone]} />
            </SettingsRow>
            <SettingsRow
              label={t("screen.bookingWindow")}
              htmlFor="booking-horizon-days"
              description={t("settings.bookingWindowHint")}
            >
              <Select
                value={String(horizonDays)}
                onValueChange={(value) => {
                  if (value === null) return;
                  void form.setValue("horizonDays", value, {
                    shouldDirty: true,
                  });
                }}
              >
                <SelectTrigger id="booking-horizon-days" className="w-32">
                  <span>
                    {t("screen.days", { count: Number(horizonDays) })}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {horizonChoices.map((choice) => (
                    <SelectItem key={choice} value={String(choice)}>
                      {t("screen.days", { count: choice })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError errors={[errors.horizonDays]} />
            </SettingsRow>
            <SettingsRow
              label={t("settings.minimumNotice")}
              htmlFor="booking-min-notice"
              description={t("settings.minimumNoticeHint")}
            >
              <Select
                value={String(minNoticeMinutes)}
                onValueChange={(value) => {
                  if (value === null) return;
                  void form.setValue("minNoticeMinutes", value, {
                    shouldDirty: true,
                  });
                }}
              >
                <SelectTrigger id="booking-min-notice" className="w-44">
                  <span>{noticeLabel(Number(minNoticeMinutes), t)}</span>
                </SelectTrigger>
                <SelectContent>
                  {noticeChoices.map((choice) => (
                    <SelectItem key={choice} value={String(choice)}>
                      {noticeLabel(choice, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError errors={[errors.minNoticeMinutes]} />
            </SettingsRow>
            <BookingSaveFooter
              isSubmitting={isSubmitting}
              isDirty={isDirty}
              isError={save.isError}
              isSuccess={save.isSuccess}
            />
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
