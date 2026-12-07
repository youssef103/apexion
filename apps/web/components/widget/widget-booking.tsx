"use client";

import {
  type Appointment,
  type BookingAvailability,
  type BookingAvailabilityInput,
  type BookableTypeList,
  type BookingResult,
  type CreateBookingInput,
  createBookingSchema,
  BookingConflictError,
  CalendarNotConnectedError,
  SlotUnavailableError,
} from "@systemcraft/shared";
import { Skeleton } from "@systemcraft/design-system/components";
import {
  ArrowLeftIcon,
  CalendarClockIcon,
  ChevronRightIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  type KeyboardEvent,
  type Ref,
  useEffect,
  useRef,
  useState,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SlotPicker } from "@/features/appointments/booking";
import { bookingSelfServiceUrl } from "@/features/appointments/booking";
import { client } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

/**
 * The in-widget booking flow, opened from the booking card the server offers
 * when a visitor message reads as a booking request: pick a type, pick a
 * slot, then name and email. It only ever shows a card and a panel; the
 * conversation and the agent pipeline are untouched.
 */

export type WidgetBookingApi = {
  listTypes: () => Promise<BookableTypeList>;
  getAvailability: (
    input: BookingAvailabilityInput,
  ) => Promise<BookingAvailability>;
  book: (input: CreateBookingInput) => Promise<BookingResult>;
};

type Step = "type" | "slot" | "details";

type StepTitleKey =
  "booking.chooseAppointment" | "booking.chooseTime" | "booking.yourDetails";

const STEP_TITLES: Record<Step, StepTitleKey> = {
  type: "booking.chooseAppointment",
  slot: "booking.chooseTime",
  details: "booking.yourDetails",
};

const STEPS: readonly Step[] = ["type", "slot", "details"];

type BookingErrorTranslator = (
  key: "booking.slotTaken" | "booking.changing" | "booking.unavailable",
) => string;

/** The one-liner a booking error shows; `null` falls back to a generic retry. */
function bookingErrorCopy(
  error: unknown,
  t: BookingErrorTranslator,
): string | null {
  if (error instanceof SlotUnavailableError) {
    return t("booking.slotTaken");
  }
  if (error instanceof BookingConflictError) {
    return t("booking.changing");
  }
  if (error instanceof CalendarNotConnectedError) {
    return t("booking.unavailable");
  }
  return null;
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      Retry
    </button>
  );
}

function ErrorState({ copy, onRetry }: { copy: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 py-4 text-center">
      <p className="text-sm text-muted-foreground">{copy}</p>
      <RetryButton onClick={onRetry} />
    </div>
  );
}

type BookingField = "name" | "email" | "notes";
type BookingFieldErrors = Partial<Record<BookingField, string>>;

type BookingParseError = Extract<
  ReturnType<typeof createBookingSchema.safeParse>,
  { success: false }
>["error"];

function fieldErrorsFromParse(error: BookingParseError): BookingFieldErrors {
  const errors: BookingFieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === "name" || field === "email" || field === "notes") {
      errors[field] ??= issue.message;
    }
  }
  return errors;
}

function BookingFieldError({
  id,
  message,
}: {
  id: string;
  message: string | undefined;
}) {
  return message ? (
    <p id={id} role="alert" className="px-1 text-xs text-destructive">
      {message}
    </p>
  ) : null;
}

function TypeStep({
  api,
  onSelect,
}: {
  api: WidgetBookingApi;
  onSelect: (typeId: string) => void;
}) {
  const t = useTranslations("widget");
  const query = useQuery({
    queryKey: ["booking", "types"],
    queryFn: api.listTypes,
  });

  if (query.isPending) {
    return (
      <div aria-hidden className="flex flex-col gap-2">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-12 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        copy={bookingErrorCopy(query.error, t) ?? t("booking.genericError")}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (query.data.types.length === 0) {
    return (
      <p className="px-1 py-4 text-center text-sm text-muted-foreground">
        {t("booking.noTypes")}
      </p>
    );
  }
  return (
    <ul className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      {query.data.types.map((type) => (
        <li key={type.id} className="border-b last:border-b-0">
          <button
            type="button"
            onClick={() => onSelect(type.id)}
            className="group/type flex w-full items-center gap-3 px-3.5 py-2.5 text-start text-[13px] leading-snug transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
          >
            <span className="min-w-0 flex-1">{type.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {t("booking.minutes", { count: type.durationMinutes })}
              {type.meetingType === "in-place"
                ? ` · ${t("booking.inPerson")}`
                : ""}
            </span>
            <ChevronRightIcon
              className="size-3.5 shrink-0 text-(--widget-accent) transition-transform group-hover/type:translate-x-0.5 rtl:group-hover/type:-translate-x-0.5"
              aria-hidden
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

function SlotStep({
  api,
  typeId,
  override,
  value,
  onSelect,
  notice,
}: {
  api: WidgetBookingApi;
  typeId: string;
  /** Availability carried in from a taken-slot error; replaces the fetch. */
  override: BookingAvailability | null;
  value: string | null;
  onSelect: (start: string) => void;
  notice: string | null;
}) {
  const t = useTranslations("widget");
  const query = useQuery({
    queryKey: ["booking", "availability", typeId],
    queryFn: () => api.getAvailability({ typeId }),
    enabled: override === null,
  });
  const data = override ?? query.data ?? null;

  if (override === null && query.isPending) {
    return (
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-8 w-full rounded-lg" />
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
            <Skeleton key={index} className="h-8 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }
  if (data === null) {
    return (
      <ErrorState
        copy={
          (query.error && bookingErrorCopy(query.error, t)) ??
          t("booking.genericError")
        }
        onRetry={() => void query.refetch()}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {notice ? (
        <p role="status" className="px-1 text-xs text-destructive">
          {notice}
        </p>
      ) : null}
      <SlotPicker
        key={`${typeId}:${data.slots.length}:${data.slots[0] ?? ""}`}
        availability={data}
        value={value}
        onSelect={onSelect}
        accent
      />
    </div>
  );
}

function DetailsStep({
  api,
  typeId,
  start,
  onBooked,
  onUnavailable,
}: {
  api: WidgetBookingApi;
  typeId: string;
  start: string;
  onBooked: (result: BookingResult) => void;
  /** A taken slot carries refreshed availability to offer alternatives. */
  onUnavailable: (availability: BookingAvailability | null) => void;
}) {
  const t = useTranslations("widget");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [fieldErrors, setFieldErrors] = useState<BookingFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createBookingSchema.safeParse({
      typeId,
      start,
      name,
      email,
      notes: notes.trim() === "" ? undefined : notes,
    });
    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromParse(parsed.error));
      return;
    }
    setFieldErrors({});
    setError(null);
    setSubmitting(true);
    api
      .book(parsed.data)
      .then(onBooked)
      .catch((cause: unknown) => {
        if (cause instanceof SlotUnavailableError) {
          onUnavailable(cause.data ?? null);
          return;
        }
        setError(bookingErrorCopy(cause, t) ?? t("booking.genericError"));
      })
      .finally(() => setSubmitting(false));
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <div className="flex flex-col gap-1">
        <label
          htmlFor="booking-name"
          className="px-1 text-xs font-medium text-muted-foreground"
        >
          {t("booking.name")}
        </label>
        <input
          id="booking-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setFieldErrors((current) => ({ ...current, name: undefined }));
          }}
          autoComplete="name"
          aria-invalid={fieldErrors.name ? true : undefined}
          aria-describedby={fieldErrors.name ? "booking-name-error" : undefined}
          className="h-9 rounded-lg border bg-background px-3 text-sm transition-colors outline-none focus:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring/50 aria-[invalid]:border-destructive dark:bg-input/30"
        />
        <BookingFieldError id="booking-name-error" message={fieldErrors.name} />
      </div>
      <div className="flex flex-col gap-1">
        <label
          htmlFor="booking-email"
          className="px-1 text-xs font-medium text-muted-foreground"
        >
          {t("booking.email")}
        </label>
        <input
          id="booking-email"
          type="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setFieldErrors((current) => ({ ...current, email: undefined }));
          }}
          autoComplete="email"
          aria-invalid={fieldErrors.email ? true : undefined}
          aria-describedby={
            fieldErrors.email ? "booking-email-error" : undefined
          }
          className="h-9 rounded-lg border bg-background px-3 text-sm transition-colors outline-none focus:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring/50 aria-[invalid]:border-destructive dark:bg-input/30"
        />
        <BookingFieldError
          id="booking-email-error"
          message={fieldErrors.email}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label
          htmlFor="booking-notes"
          className="px-1 text-xs font-medium text-muted-foreground"
        >
          {t("booking.noteOptional")}
        </label>
        <textarea
          id="booking-notes"
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value);
            setFieldErrors((current) => ({ ...current, notes: undefined }));
          }}
          rows={2}
          maxLength={1000}
          placeholder={t("booking.notePlaceholder")}
          aria-invalid={fieldErrors.notes ? true : undefined}
          aria-describedby={
            fieldErrors.notes ? "booking-notes-error" : undefined
          }
          className="rounded-lg border bg-background px-3 py-2 text-sm transition-colors outline-none focus:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring/50 aria-[invalid]:border-destructive dark:bg-input/30"
        />
        <BookingFieldError
          id="booking-notes-error"
          message={fieldErrors.notes}
        />
      </div>
      {error ? (
        <div className="flex flex-col gap-2">
          <p role="alert" className="px-1 text-xs text-destructive">
            {error}
          </p>
          <RetryButton
            onClick={() => {
              setError(null);
            }}
          />
        </div>
      ) : null}
      <button
        type="submit"
        disabled={submitting}
        className="mt-1 h-9 shrink-0 rounded-lg bg-(--widget-accent) text-sm font-medium text-(--widget-accent-foreground) transition-[opacity,transform] outline-none focus-visible:ring-2 focus-visible:ring-(--widget-accent)/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.97] disabled:opacity-40"
      >
        {submitting ? t("booking.bookingInProgress") : t("booking.book")}
      </button>
    </form>
  );
}

function handlePanelKeyDown(
  event: KeyboardEvent<HTMLDivElement>,
  onClose: () => void,
) {
  if (event.key === "Escape") {
    event.stopPropagation();
    onClose();
    return;
  }
  if (event.key !== "Tab") return;
  // The chat behind the panel stays reachable to a screen reader only;
  // Tab must cycle inside the panel instead of escaping into it.
  const focusables = event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  if (focusables.length === 0) {
    event.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  const inside =
    active instanceof HTMLElement && event.currentTarget.contains(active);
  if (event.shiftKey && (active === first || !inside)) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && (active === last || !inside)) {
    event.preventDefault();
    first?.focus();
  }
}

function useBookingPanelState() {
  const [step, setStep] = useState<Step>("type");
  const [typeId, setTypeId] = useState<string | null>(null);
  const [availability, setAvailability] = useState<BookingAvailability | null>(
    null,
  );
  const [start, setStart] = useState<string | null>(null);
  const [slotNotice, setSlotNotice] = useState<string | null>(null);
  return {
    step,
    setStep,
    typeId,
    setTypeId,
    availability,
    setAvailability,
    start,
    setStart,
    slotNotice,
    setSlotNotice,
  };
}

export function WidgetBookingPanel({
  api,
  onClose,
  onBooked,
  className,
}: {
  api: WidgetBookingApi;
  onClose: () => void;
  /** A completed booking closes the panel and shows its confirmation card. */
  onBooked: (result: BookingResult) => void;
  className?: string;
}) {
  const {
    step,
    setStep,
    typeId,
    setTypeId,
    availability,
    setAvailability,
    start,
    setStart,
    slotNotice,
    setSlotNotice,
  } = useBookingPanelState();
  const t = useTranslations("widget");
  const queryClient = useQueryClient();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const stepIndex = STEPS.indexOf(step);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  function chooseType(id: string) {
    setTypeId(id);
    setAvailability(null);
    setStart(null);
    setSlotNotice(null);
    setStep("slot");
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("booking.title")}
      onKeyDown={(event) => handlePanelKeyDown(event, onClose)}
      className={cn(
        "absolute inset-0 z-10 flex flex-col bg-background",
        className,
      )}
    >
      <header className="flex shrink-0 items-center gap-1 border-b px-3 py-2">
        <button
          type="button"
          onClick={() => setStep(STEPS[stepIndex - 1] ?? "type")}
          disabled={stepIndex === 0}
          aria-label={t("booking.back")}
          className="flex size-8 items-center justify-center rounded-lg transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.94] disabled:invisible"
        >
          <ArrowLeftIcon className="size-4" aria-hidden />
        </button>
        <p className="min-w-0 flex-1 truncate px-1 text-sm font-medium">
          {t(STEP_TITLES[step])}
        </p>
        <p
          aria-hidden
          className="shrink-0 text-xs text-muted-foreground tabular-nums"
        >
          {stepIndex + 1}/{STEPS.length}
        </p>
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label={t("booking.close")}
          className="flex size-8 items-center justify-center rounded-lg transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.94]"
        >
          <XIcon className="size-4" aria-hidden />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        {step === "type" ? (
          <TypeStep api={api} onSelect={chooseType} />
        ) : step === "slot" && typeId ? (
          <>
            <SlotStep
              api={api}
              typeId={typeId}
              override={availability}
              value={start}
              onSelect={setStart}
              notice={slotNotice}
            />
            <button
              type="button"
              disabled={!start}
              onClick={() => setStep("details")}
              className="mt-3 h-9 w-full shrink-0 rounded-lg bg-(--widget-accent) text-sm font-medium text-(--widget-accent-foreground) transition-[opacity,transform] outline-none focus-visible:ring-2 focus-visible:ring-(--widget-accent)/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.97] disabled:opacity-40"
            >
              {start ? t("booking.continue") : t("booking.pickTime")}
            </button>
          </>
        ) : step === "details" && typeId && start ? (
          <DetailsStep
            api={api}
            typeId={typeId}
            start={start}
            onBooked={onBooked}
            onUnavailable={(refreshed) => {
              setSlotNotice(t("booking.slotTaken"));
              if (refreshed) {
                setAvailability(refreshed);
              } else {
                // No refreshed data in hand: drop the override and refetch.
                setAvailability(null);
                void queryClient.invalidateQueries({
                  queryKey: ["booking", "availability", typeId],
                });
              }
              setStart(null);
              setStep("slot");
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

/** Appointment range in the visitor's own time zone, "{date}, 14:00 – 14:30". */
function appointmentRange(appointment: Appointment, yourTime: string): string {
  const range = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
  const start = new Date(appointment.start);
  const end = new Date(appointment.end);
  return `${range.format(start)} – ${clock.format(end)} ${yourTime}`;
}

/** The absolute manage link, or `null` when it can't be built. */
function selfServiceLink(token: string): string | null {
  try {
    return bookingSelfServiceUrl(
      process.env["NEXT_PUBLIC_APP_URL"] ?? window.location.origin,
      token,
    );
  } catch {
    return null;
  }
}

/**
 * The conversation card shown after a booking: its summary, the Meet link
 * when one exists, and the self-service link rendered as a button — the raw
 * token never appears as text.
 */
export function WidgetBookingConfirmation({
  appointment: initial,
  token,
}: {
  appointment: Appointment;
  token: string;
}) {
  const t = useTranslations("widget");
  const [appointment, setAppointment] = useState(initial);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const pending = appointment.status === "pending";

  // Meet conferences settle asynchronously; a bounded poll shows the final
  // state soon, and a still-pending booking keeps its honest copy.
  useEffect(() => {
    if (appointment.status !== "pending" || attempt >= 5) return;
    const timer = setTimeout(() => {
      client.booking
        .lookup({ token })
        .then(setAppointment)
        .catch(() => {})
        .finally(() => setAttempt((current) => current + 1));
    }, 2_000);
    return () => clearTimeout(timer);
  }, [appointment.status, token, attempt]);

  const manageUrl = selfServiceLink(token);

  return (
    <div className="ps-9">
      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <div className="flex flex-col gap-2 border-b bg-muted/40 px-3.5 py-2.5">
          <p className="flex items-center gap-2 text-sm font-medium">
            <CalendarClockIcon
              className="size-4 shrink-0 text-(--widget-accent)"
              aria-hidden
            />
            {appointment.typeTitle}
          </p>
          <p className="text-xs/relaxed text-muted-foreground">
            {appointmentRange(appointment, t("booking.yourTime"))}
          </p>
          {appointment.notes ? (
            <p className="text-xs/relaxed whitespace-pre-wrap text-muted-foreground">
              {t("booking.note", { notes: appointment.notes })}
            </p>
          ) : null}
          {pending ? (
            <p role="status" className="text-xs/relaxed text-muted-foreground">
              {t("booking.pending")}
            </p>
          ) : null}
          {appointment.status === "cancelled" ? (
            <p className="text-xs/relaxed text-muted-foreground">
              {t("booking.cancelled")}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col p-1.5">
          {appointment.status === "confirmed" && appointment.googleMeetLink ? (
            <a
              href={appointment.googleMeetLink}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg px-2 py-2 text-sm font-medium text-(--widget-accent) transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
            >
              {t("booking.joinCall")}
            </a>
          ) : null}
          {appointment.status !== "cancelled" && manageUrl ? (
            <>
              <a
                href={manageUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg px-2 py-2 text-sm font-medium transition-[color,transform] outline-none hover:bg-muted/60 focus-visible:bg-muted/60 active:scale-[0.97]"
              >
                {t("booking.manage")}
              </a>
              <button
                type="button"
                onClick={async () => {
                  if (!manageUrl) return;
                  try {
                    await navigator.clipboard.writeText(manageUrl);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  } catch {
                    /* clipboard unavailable; the link is still openable above */
                  }
                }}
                className="rounded-lg px-2 py-2 text-sm font-medium transition-[color,transform] outline-none hover:bg-muted/60 focus-visible:bg-muted/60 active:scale-[0.97]"
              >
                {copied ? t("booking.copied") : t("booking.copyLink")}
              </button>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** The conversation card that opens the booking panel. */
export function WidgetBookingOffer({
  triggerRef,
  onOpen,
}: {
  triggerRef: Ref<HTMLButtonElement> | undefined;
  onOpen: () => void;
}) {
  const t = useTranslations("widget");
  return (
    <div className="ps-9">
      <ul
        aria-label={t("booking.title")}
        className="w-full overflow-hidden rounded-xl ring-1 ring-foreground/10"
      >
        <li>
          <button
            ref={triggerRef}
            type="button"
            onClick={onOpen}
            className="group/offer flex w-full items-center gap-3 px-3.5 py-2.5 text-start text-[13px] leading-snug transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
          >
            <CalendarClockIcon
              className="size-4 shrink-0 text-(--widget-accent)"
              aria-hidden
            />
            <span className="min-w-0 flex-1">{t("booking.title")}</span>
            <ChevronRightIcon
              className="size-3.5 shrink-0 text-(--widget-accent) transition-transform group-hover/offer:translate-x-0.5 rtl:group-hover/offer:-translate-x-0.5"
              aria-hidden
            />
          </button>
        </li>
      </ul>
    </div>
  );
}
