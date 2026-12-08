"use client";

import {
  APPOINTMENT_DURATION_MINUTES_MAX,
  APPOINTMENT_MINUTES_MULTIPLE,
  APPOINTMENT_TITLE_MAX_LENGTH,
  saveAppointmentTypeSchema,
  type AppointmentType,
  type AppointmentTypeList,
  type SaveAppointmentTypeInput,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { ArchiveIcon, Loader2Icon, PencilIcon, PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useWatch, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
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
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
} from "@systemcraft/design-system/components";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { AppointmentTypeNotFoundError } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { CalendarDot, useCalendarScope } from "../calendars/calendar-scope";

/** The shared schema judges the saved type; the form just coerces the minutes. */
const typeFormSchema = saveAppointmentTypeSchema.extend({
  durationMinutes: z.coerce
    .number()
    .pipe(saveAppointmentTypeSchema.shape.durationMinutes),
  // The select's empty value means "use the default calendar".
  calendarId: z
    .union([z.literal(""), z.uuid()])
    .transform((value) => (value === "" ? null : value)),
});

type TypeFormInput = z.input<typeof typeFormSchema>;

function pluralMinutes(
  minutes: number,
  t: ReturnType<typeof useTranslations>,
): string {
  return t("types.minutes", { count: minutes });
}

function typeBadge(
  type: AppointmentType,
  t: ReturnType<typeof useTranslations>,
) {
  return type.status === "archived" ? (
    <Badge variant="outline" className="text-muted-foreground">
      {t("types.archived")}
    </Badge>
  ) : (
    <Badge variant="outline">{t("types.active")}</Badge>
  );
}

function replaceType(
  queryClient: ReturnType<typeof useQueryClient>,
  type: AppointmentType,
) {
  queryClient.setQueryData<AppointmentTypeList>(
    orpc.appointments.listTypes.queryKey(),
    (current) =>
      current
        ? {
            types: current.types.map((entry) =>
              entry.id === type.id ? type : entry,
            ),
          }
        : current,
  );
}

/** Add or edit one appointment type: its title and how long it lasts. */
function TypeDialog({
  open,
  type,
  onOpenChange,
}: {
  open: boolean;
  /** The type being edited, or null to add a new one. */
  type: AppointmentType | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const form = useForm<TypeFormInput, unknown, SaveAppointmentTypeInput>({
    resolver: zodResolver(typeFormSchema),
    defaultValues: {
      title: type?.title ?? "",
      durationMinutes: type?.durationMinutes ?? 30,
      meetingType: type?.meetingType ?? "remote",
      location: type?.location ?? "",
      calendarId: type?.calendarId ?? "",
    },
  });
  const { errors, isSubmitting } = form.formState;
  const meetingType = useWatch({ control: form.control, name: "meetingType" });
  const { data: calendars } = useSuspenseQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );

  useEffect(() => {
    if (open) {
      form.reset({
        title: type?.title ?? "",
        durationMinutes: type?.durationMinutes ?? 30,
        meetingType: type?.meetingType ?? "remote",
        location: type?.location ?? "",
        calendarId: type?.calendarId ?? "",
      });
    }
  }, [form, open, type]);

  const onSubmit = form.handleSubmit(async (values) => {
    const [, saved] = await safe<AppointmentType>(
      type
        ? client.appointments.updateType({ id: type.id, ...values })
        : client.appointments.createType(values),
    );
    if (!saved) {
      form.setError("root", { message: t("types.saveFailed") });
      return;
    }
    if (type) {
      replaceType(queryClient, saved);
    } else {
      queryClient.setQueryData<AppointmentTypeList>(
        orpc.appointments.listTypes.queryKey(),
        (current) => (current ? { types: [saved, ...current.types] } : current),
      );
    }
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {type ? t("types.editTitle") : t("types.addTitle")}
          </DialogTitle>
          <DialogDescription>
            {type ? t("types.editDescription") : t("types.addDescription")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field data-invalid={!!errors.title}>
            <FieldLabel htmlFor="appointment-type-title">
              {t("types.titleLabel")}
            </FieldLabel>
            <Input
              id="appointment-type-title"
              size="lg"
              autoComplete="off"
              maxLength={APPOINTMENT_TITLE_MAX_LENGTH}
              placeholder={t("types.titlePlaceholder")}
              aria-invalid={!!errors.title}
              {...form.register("title")}
            />
            <FieldError errors={[errors.title]} />
          </Field>
          <Field data-invalid={!!errors.durationMinutes}>
            <FieldLabel htmlFor="appointment-type-duration">
              {t("types.durationLabel")}
            </FieldLabel>
            <Input
              id="appointment-type-duration"
              size="lg"
              type="number"
              inputMode="numeric"
              min={5}
              max={APPOINTMENT_DURATION_MINUTES_MAX}
              step={APPOINTMENT_MINUTES_MULTIPLE}
              aria-invalid={!!errors.durationMinutes}
              {...form.register("durationMinutes")}
            />
            <FieldError errors={[errors.durationMinutes]} />
          </Field>
          <Field data-invalid={!!errors.meetingType}>
            <FieldLabel htmlFor="appointment-type-meeting-type">
              {t("types.meetingTypeLabel")}
            </FieldLabel>
            <select
              id="appointment-type-meeting-type"
              className="h-9 rounded-lg border bg-background px-3 text-sm transition-colors outline-none focus:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/50"
              {...form.register("meetingType")}
            >
              <option value="remote">{t("types.remote")}</option>
              <option value="in-place">{t("status.inPerson")}</option>
            </select>
            <FieldError errors={[errors.meetingType]} />
          </Field>
          {meetingType === "in-place" ? (
            <Field data-invalid={!!errors.location}>
              <FieldLabel htmlFor="appointment-type-location">
                {t("types.locationLabel")}
              </FieldLabel>
              <Input
                id="appointment-type-location"
                size="lg"
                type="text"
                placeholder={t("types.locationPlaceholder")}
                aria-invalid={!!errors.location}
                {...form.register("location")}
              />
              <FieldError errors={[errors.location]} />
            </Field>
          ) : null}
          {calendars.length > 1 ? (
            <Field data-invalid={!!errors.calendarId}>
              <FieldLabel htmlFor="appointment-type-calendar">
                {t("types.calendarLabel")}
              </FieldLabel>
              <select
                id="appointment-type-calendar"
                className="h-9 rounded-lg border bg-background px-3 text-sm transition-colors outline-none focus:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/50"
                {...form.register("calendarId")}
              >
                <option value="">{t("types.calendarDefault")}</option>
                {calendars
                  .filter((calendar) => !calendar.readOnly)
                  .map((calendar) => (
                    <option key={calendar.id} value={calendar.id}>
                      {calendar.name}
                    </option>
                  ))}
              </select>
              <FieldError errors={[errors.calendarId]} />
            </Field>
          ) : null}
          <FieldError errors={[errors.root]} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}
              {type ? t("common.saveChanges") : t("types.addTitle")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ArchiveTypeButton({ type }: { type: AppointmentType }) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: async () => {
      const [, archived] = await safe<AppointmentType>(
        client.appointments.archiveType({ id: type.id }),
      );
      if (!archived) throw new Error(t("types.archiveFailed"));
      return archived;
    },
    onSuccess: (archived) => {
      replaceType(queryClient, archived);
      setOpen(false);
    },
    onError: (error) => {
      if (error instanceof AppointmentTypeNotFoundError) {
        queryClient.setQueryData<AppointmentTypeList>(
          orpc.appointments.listTypes.queryKey(),
          (current) =>
            current
              ? {
                  types: current.types.filter((entry) => entry.id !== type.id),
                }
              : current,
        );
        setOpen(false);
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (archive.isPending) return;
        if (next) archive.reset();
        setOpen(next);
      }}
    >
      <IconButton
        label={t("types.archive")}
        disabled={archive.isPending}
        onClick={() => {
          archive.reset();
          setOpen(true);
        }}
      >
        <ArchiveIcon aria-hidden />
      </IconButton>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="leading-snug">
            {t("types.archiveTitle")}
          </DialogTitle>
          <DialogDescription className="break-words">
            {t("types.archiveDescriptionStart")}{" "}
            <span className="font-medium text-foreground">{type.title}</span>.{" "}
            {t("types.archiveDescriptionEnd")}
          </DialogDescription>
        </DialogHeader>
        {archive.isError ? (
          <FieldError>{t("types.archiveFailed")}</FieldError>
        ) : null}
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" />}
            disabled={archive.isPending}
          >
            {t("common.cancel")}
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={archive.isPending}
            onClick={() => archive.mutate()}
          >
            {archive.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}
            {t("types.archive")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The appointment types visitors can book, archived ones included. */
export function AppointmentTypesSection() {
  const t = useTranslations("appointments");
  const scope = useCalendarScope();
  const {
    data: { types },
  } = useSuspenseQuery(orpc.appointments.listTypes.queryOptions());
  const [dialog, setDialog] = useState<{
    open: boolean;
    type: AppointmentType | null;
  }>({ open: false, type: null });

  return (
    <SettingsSection
      id="appointment-types"
      title={t("types.title")}
      description={t("types.description")}
      action={
        <Button
          type="button"
          variant="outline"
          onClick={() => setDialog({ open: true, type: null })}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />
          {t("types.addTitle")}
        </Button>
      }
    >
      {types.length === 0 ? (
        <Empty className="py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlusIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("types.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("types.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y">
          {types.map((type) => (
            <li
              key={type.id}
              className="grid min-w-0 gap-2 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center md:pr-5 md:pl-5"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium break-words">
                  {type.title}
                </span>
                <span className="text-xs break-words text-muted-foreground">
                  {pluralMinutes(type.durationMinutes, t)} ·{" "}
                  {type.meetingType === "in-place"
                    ? t("status.inPerson")
                    : t("status.videoCall")}
                  {type.meetingType === "in-place" && type.location
                    ? ` · ${type.location}`
                    : ""}
                </span>
              </span>
              <div className="flex items-center gap-2 sm:justify-end">
                {scope.calendars.length > 1
                  ? (() => {
                      const target =
                        scope.calendars.find(
                          (calendar) => calendar.id === type.calendarId,
                        ) ??
                        scope.calendars.find((calendar) => calendar.isDefault);
                      return target ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <CalendarDot color={target.color} />
                          {target.name}
                        </span>
                      ) : null;
                    })()
                  : null}
                {typeBadge(type, t)}
                {type.status === "active" ? (
                  <span className="flex items-center gap-0.5">
                    <IconButton
                      label={t("types.editLabel", { name: type.title })}
                      onClick={() => setDialog({ open: true, type })}
                    >
                      <PencilIcon aria-hidden />
                    </IconButton>
                    <ArchiveTypeButton type={type} />
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <TypeDialog
        open={dialog.open}
        type={dialog.type}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
      />
    </SettingsSection>
  );
}
