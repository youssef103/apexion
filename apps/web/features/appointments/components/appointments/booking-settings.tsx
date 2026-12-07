"use client";

import {
  bookingSettingsSchema,
  type BookingSettings,
  timeZoneSchema,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CheckIcon, ChevronDownIcon, Loader2Icon } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Button,
  FieldError,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { client, orpc } from "@/lib/orpc/client";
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
const HORIZON_DAY_CHOICES = [7, 14, 30, 60, 90] as const;

/** How soon before a slot a visitor may still book it. */
const NOTICE_MINUTE_CHOICES = [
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
function daysAreValid(days: SettingsFormValues["days"]): boolean {
  return days.every(
    (row) =>
      (row.open === "" && row.close === "") ||
      (row.open !== "" && row.close !== "" && row.open < row.close),
  );
}

function noticeLabel(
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
function useTimezoneChoices(timezone: string | undefined) {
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
    <div className="grid grid-cols-[4rem_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 py-2 first:pt-0 last:pb-0">
      <span className="text-sm font-medium">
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
        className="w-full max-w-28 min-w-0"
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
        className="w-full max-w-28 min-w-0"
      />
      {closed ? (
        <span className="col-span-3 col-start-2 text-xs text-muted-foreground">
          {t("settings.closed")}
        </span>
      ) : null}
    </div>
  );
}

function DayRows({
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
    <div className="flex flex-col divide-y divide-foreground/5">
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
export function BookingSettingsSection() {
  const t = useTranslations("appointments");
  const { data: settings } = useSuspenseQuery(
    orpc.appointments.getSettings.queryOptions(),
  );
  const [scheduleOpen, setScheduleOpen] = useState(false);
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
  const openDayCount = days.filter((row) => row.open && row.close).length;

  const onSubmit = form.handleSubmit(
    async (values) => {
      if (!daysAreValid(values.days)) {
        setScheduleOpen(true);
        return;
      }
      save.reset();
      await save.mutateAsync(values).catch(() => undefined);
    },
    () => setScheduleOpen(true),
  );

  return (
    <SettingsSection
      id="booking-schedule"
      title={t("settings.title")}
      description={t("settings.description")}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col">
        <details
          className="group"
          open={scheduleOpen}
          onToggle={(event) => setScheduleOpen(event.currentTarget.open)}
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 transition-colors outline-none hover:bg-muted/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset md:px-5 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">
              <span className="block text-sm font-medium">
                {t("settings.daysOpen", {
                  count: openDayCount,
                  timezone,
                })}
              </span>
              <span className="mt-0.5 block text-[13px] text-muted-foreground">
                {t("settings.daysAhead", { count: Number(horizonDays) })} ·{" "}
                {noticeLabel(Number(minNoticeMinutes), t)}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2 text-sm font-medium text-foreground">
              <span className="group-open:hidden">
                {t("settings.editSchedule")}
              </span>
              <span className="hidden group-open:inline">
                {t("settings.closeEditor")}
              </span>
              <ChevronDownIcon
                className="size-4 transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </span>
          </summary>
          <div className="flex flex-col border-t border-foreground/10">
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
                  void form.setValue("timezone", value, { shouldDirty: true });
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
          </div>
        </details>
        <BookingSaveFooter
          isSubmitting={isSubmitting}
          isDirty={isDirty}
          isError={save.isError}
          isSuccess={save.isSuccess}
        />
      </form>
    </SettingsSection>
  );
}
