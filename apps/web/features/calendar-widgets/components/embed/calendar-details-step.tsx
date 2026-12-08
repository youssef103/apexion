"use client";

import {
  type BookableType,
  type BookingAvailability,
  type BookingResult,
  SlotUnavailableError,
  createBookingSchema,
} from "@systemcraft/shared";
import {
  Button,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Textarea,
} from "@systemcraft/design-system/components";
import { CalendarClockIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { bookingIssue } from "./booking-issue";
import { formatAppointmentRange } from "./format";
import type { CalendarBookingApi } from "./use-calendar-booking-api";

export type CalendarBookingDraft = {
  name: string;
  email: string;
  notes: string;
};

export const EMPTY_DRAFT: CalendarBookingDraft = {
  name: "",
  email: "",
  notes: "",
};

type DraftField = keyof CalendarBookingDraft;
type FieldErrors = Partial<Record<DraftField, true>>;

const ERROR_KEYS = {
  name: "details.nameError",
  email: "details.emailError",
  notes: "details.notesError",
} as const;

export function CalendarDetailsStep({
  api,
  type,
  start,
  notesEnabled,
  draft,
  onDraftChange,
  onChangeTime,
  onBooked,
  onSlotTaken,
  onUnavailable,
}: {
  api: CalendarBookingApi;
  type: BookableType;
  start: string;
  notesEnabled: boolean;
  /** Kept by the flow so a taken slot doesn't lose what the visitor typed. */
  draft: CalendarBookingDraft;
  onDraftChange: (draft: CalendarBookingDraft) => void;
  onChangeTime: () => void;
  onBooked: (result: BookingResult) => void;
  onSlotTaken: (availability: BookingAvailability | null) => void;
  onUnavailable: () => void;
}) {
  const t = useTranslations("calendarEmbed");
  const locale = useLocale();
  const id = useId();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function update(field: DraftField, value: string) {
    onDraftChange({ ...draft, [field]: value });
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const notes = notesEnabled ? draft.notes.trim() : "";
    const parsed = createBookingSchema.safeParse({
      typeId: type.id,
      start,
      name: draft.name,
      email: draft.email,
      notes: notes === "" ? undefined : notes,
    });
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "name" || field === "email" || field === "notes") {
          errors[field] = true;
        }
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setError(null);
    setSubmitting(true);
    api
      .book(parsed.data)
      .then(onBooked)
      .catch((cause: unknown) => {
        const issue = bookingIssue(cause);
        switch (issue) {
          case "slotTaken":
            onSlotTaken(
              cause instanceof SlotUnavailableError
                ? (cause.data ?? null)
                : null,
            );
            return;
          case "unavailable":
            onUnavailable();
            return;
          case "conflict":
            setError(t("states.conflict"));
            return;
          case "rateLimited":
            setError(t("states.rateLimited"));
            return;
          case "generic":
            setError(t("states.bookError"));
            return;
          default: {
            const unhandled: never = issue;
            throw new Error(`Unhandled booking issue: ${String(unhandled)}`);
          }
        }
      })
      .finally(() => setSubmitting(false));
  }

  function fieldProps(field: DraftField) {
    const invalid = fieldErrors[field] === true;
    return {
      id: `${id}-${field}`,
      value: draft[field],
      "aria-invalid": invalid ? true : undefined,
      "aria-describedby": invalid ? `${id}-${field}-error` : undefined,
    };
  }

  function errorFor(field: DraftField) {
    return fieldErrors[field] ? (
      <FieldError id={`${id}-${field}-error`} className="text-xs">
        {t(ERROR_KEYS[field])}
      </FieldError>
    ) : null;
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="flex items-start gap-3 rounded-xl bg-muted/50 px-3.5 py-3">
        <CalendarClockIcon
          className="mt-0.5 size-4 shrink-0 text-(--widget-accent)"
          aria-hidden
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-sm font-medium break-words">{type.title}</p>
          <p className="text-xs text-muted-foreground">
            {formatAppointmentRange(locale, start, type.durationMinutes)}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onChangeTime}
          className="shrink-0"
        >
          {t("details.changeTime")}
        </Button>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-name`}>{t("details.name")}</FieldLabel>
        <Input
          {...fieldProps("name")}
          size="lg"
          autoComplete="name"
          onChange={(event) => update("name", event.target.value)}
        />
        {errorFor("name")}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-email`}>{t("details.email")}</FieldLabel>
        <Input
          {...fieldProps("email")}
          size="lg"
          type="email"
          inputMode="email"
          autoComplete="email"
          onChange={(event) => update("email", event.target.value)}
        />
        {errorFor("email")}
      </Field>
      {notesEnabled ? (
        <Field>
          <FieldLabel htmlFor={`${id}-notes`}>{t("details.notes")}</FieldLabel>
          <Textarea
            {...fieldProps("notes")}
            rows={3}
            maxLength={1000}
            placeholder={t("details.notesPlaceholder")}
            onChange={(event) => update("notes", event.target.value)}
          />
          {errorFor("notes")}
        </Field>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}
      <Button
        type="submit"
        size="lg"
        disabled={submitting}
        aria-busy={submitting || undefined}
        className="w-full bg-(--widget-accent) text-(--widget-accent-foreground) hover:bg-(--widget-accent)/90 focus-visible:ring-(--widget-accent)/50"
      >
        {submitting ? t("details.booking") : t("details.book")}
      </Button>
    </form>
  );
}
