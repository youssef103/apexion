"use client";

import {
  type Appointment,
  type BookingAvailability,
  AppointmentTypeNotFoundError,
  BookingConflictError,
  CalendarNotConnectedError,
  SelfServiceTokenInvalidError,
  SlotUnavailableError,
} from "@systemcraft/shared";
import { Badge, Skeleton } from "@systemcraft/design-system/components";
import { CalendarClockIcon, VideoIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SlotPicker } from "@/components/booking/slot-picker";
import { client } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

/**
 * The /booking self-service view: an appointment read through its link's
 * token, with reschedule and cancel for the statuses that allow them. It
 * lives outside the widget iframe and never uses a visitor token.
 */

const STATUS_BADGES: Record<Appointment["status"], string> = {
  pending: "Being confirmed…",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

/** "{medium date}, 14:00 – 14:30" in the schedule's time zone when known. */
function formatRange(
  appointment: Appointment,
  timezone: string | null,
): string {
  const zone = timezone ?? undefined;
  const range = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  });
  const clock = new Intl.DateTimeFormat("en", {
    timeStyle: "short",
    timeZone: zone,
  });
  const suffix = timezone ? ` (${timezone})` : " (your time)";
  return `${range.format(new Date(appointment.start))} – ${clock.format(new Date(appointment.end))}${suffix}`;
}

/** The honest dead-link state: nothing to show, nothing meaningful to go back to. */
export function BookingInvalid() {
  return (
    <main className="light flex min-h-svh items-center justify-center bg-background p-4 text-foreground">
      <div className="w-full max-w-[420px] rounded-2xl border bg-background px-6 py-8 shadow-sheet">
        <h1 className="text-lg font-semibold">
          This booking link is no longer valid.
        </h1>
        <p className="mt-2 text-sm/relaxed text-muted-foreground">
          The appointment it opened may have been cancelled or changed. Check
          the Calendar invitation for the latest link.
        </p>
        <button
          type="button"
          onClick={() => window.history.back()}
          className="mt-5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Back
        </button>
      </div>
    </main>
  );
}

/** The one-liner an action error shows. */
function actionErrorCopy(error: unknown): string {
  if (error instanceof SlotUnavailableError) {
    return "That time was just taken. Pick another.";
  }
  if (error instanceof BookingConflictError) {
    return "The booking is changing right now. Try again shortly.";
  }
  if (error instanceof CalendarNotConnectedError) {
    return "Bookings aren't available right now.";
  }
  if (error instanceof SelfServiceTokenInvalidError) {
    return "This link is no longer valid.";
  }
  return "Something went wrong. Try again.";
}

function primaryButton(disabled = false): string {
  return cn(
    "h-9 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-40",
    disabled && "opacity-40",
  );
}

function secondaryButton(): string {
  return "h-9 rounded-lg border px-3 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50";
}

function TypeUnavailable({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm/relaxed text-muted-foreground">
        This appointment&apos;s booking type is no longer offered, so it
        can&apos;t be rescheduled here. Contact us to reschedule.
      </p>
      <button type="button" onClick={onBack} className={secondaryButton()}>
        Back
      </button>
    </div>
  );
}

function SlotPickerArea({
  availability,
  loading,
  failure,
  start,
  onSelect,
  onRetry,
}: {
  availability: BookingAvailability | null;
  loading: boolean;
  failure: "type-unavailable" | "error" | null;
  start: string | null;
  onSelect: (start: string) => void;
  onRetry: () => void;
}) {
  return (
    <>
      {availability ? (
        <SlotPicker
          key={`${availability.slots.length}:${availability.slots[0] ?? ""}`}
          availability={availability}
          value={start}
          onSelect={onSelect}
        />
      ) : loading ? (
        <div aria-hidden className="flex flex-col gap-2">
          <Skeleton className="h-8 w-full rounded-lg" />
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
              <Skeleton key={index} className="h-8 rounded-lg" />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <p className="text-sm text-muted-foreground">
            {failure === "error"
              ? "We couldn't load the open times. Try again."
              : "Bookings aren't available right now."}
          </p>
          {failure === "error" ? (
            <button
              type="button"
              onClick={onRetry}
              className={secondaryButton()}
            >
              Retry
            </button>
          ) : null}
        </div>
      )}
    </>
  );
}

function Reschedule({
  token,
  typeId,
  availability,
  failure,
  loading,
  onAvailability,
  onRetry,
  onDone,
  onBack,
}: {
  token: string;
  typeId: string | null;
  availability: BookingAvailability | null;
  failure: "type-unavailable" | "error" | null;
  loading: boolean;
  onAvailability: (availability: BookingAvailability) => void;
  onRetry: () => void;
  onDone: (appointment: Appointment) => void;
  onBack: () => void;
}) {
  const [start, setStart] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // A removed or archived booked type leaves nothing to move to.
  if (typeId === null || failure === "type-unavailable") {
    return <TypeUnavailable onBack={onBack} />;
  }

  function submit() {
    if (!start) return;
    setSubmitting(true);
    setNotice(null);
    client.booking
      .reschedule({ token, start })
      .then((appointment) => onDone(appointment))
      .catch((cause: unknown) => {
        if (cause instanceof SlotUnavailableError) {
          // Refreshed availability comes with the error when the server
          // could recompute it; otherwise the picker refetches.
          if (cause.data) onAvailability(cause.data);
          else onRetry();
          setNotice("That time was just taken. Pick another.");
          setStart(null);
          return;
        }
        setNotice(actionErrorCopy(cause));
      })
      .finally(() => setSubmitting(false));
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">Pick a new time</p>
      <SlotPickerArea
        availability={availability}
        loading={loading}
        failure={failure}
        start={start}
        onSelect={setStart}
        onRetry={onRetry}
      />
      {notice ? (
        <p role="alert" className="text-xs text-destructive">
          {notice}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!start || submitting}
          onClick={submit}
          className={primaryButton(!start || submitting)}
        >
          {submitting ? "Moving…" : "Move to this time"}
        </button>
        <button type="button" onClick={onBack} className={secondaryButton()}>
          Back
        </button>
      </div>
    </div>
  );
}

type AvailabilityFailure = "type-unavailable" | "error" | null;

function useSelfServiceAvailability(token: string, canReschedule: boolean) {
  const [availability, setAvailability] = useState<BookingAvailability | null>(
    null,
  );
  const [failure, setFailure] = useState<AvailabilityFailure>(null);
  const [attempt, setAttempt] = useState(0);

  const loading = canReschedule && availability === null && failure === null;

  useEffect(() => {
    if (!canReschedule) return;
    let cancelled = false;
    client.booking
      .selfServiceAvailability({ token })
      .then((data) => {
        if (cancelled) return;
        setAvailability(data);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setAvailability(null);
        setFailure(
          cause instanceof AppointmentTypeNotFoundError
            ? "type-unavailable"
            : "error",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt, canReschedule]);

  const retry = useCallback(() => {
    setAvailability(null);
    setFailure(null);
    setAttempt((current) => current + 1);
  }, []);

  return { availability, failure, loading, setAvailability, retry };
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          /* clipboard unavailable */
        }
      }}
      className={secondaryButton()}
    >
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

function AppointmentSummary({
  appointment,
  timezone,
}: {
  appointment: Appointment;
  timezone: string | null;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <CalendarClockIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          {appointment.typeTitle}
        </p>
        <Badge
          variant={appointment.status === "cancelled" ? "outline" : "secondary"}
        >
          {STATUS_BADGES[appointment.status]}
        </Badge>
      </div>
      <p className="text-sm/relaxed text-muted-foreground">
        {formatRange(appointment, timezone)}
      </p>
      <p className="text-sm/relaxed text-muted-foreground">
        {appointment.visitorName} · {appointment.visitorEmail}
      </p>
      {appointment.notes ? (
        <p className="text-sm/relaxed whitespace-pre-wrap text-muted-foreground">
          Note: {appointment.notes}
        </p>
      ) : null}
      {appointment.location ? (
        <p className="text-sm/relaxed text-muted-foreground">
          Location: {appointment.location}
        </p>
      ) : null}
      {appointment.status === "cancelled" ? (
        <p className="text-sm/relaxed text-muted-foreground">
          This appointment was cancelled.
        </p>
      ) : null}
      {appointment.status === "confirmed" && appointment.googleMeetLink ? (
        <a
          href={appointment.googleMeetLink}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:underline"
        >
          <VideoIcon className="size-4" aria-hidden />
          Join the video call
        </a>
      ) : null}
    </div>
  );
}

function SummaryActions({
  actionable,
  success,
  actionError,
  onReschedule,
  onCancel,
}: {
  actionable: boolean;
  success: string | null;
  actionError: string | null;
  onReschedule: () => void;
  onCancel: () => void;
}) {
  if (!actionable) return null;
  return (
    <>
      {success ? (
        <p role="status" className="text-sm/relaxed text-muted-foreground">
          {success}
        </p>
      ) : null}
      {actionError ? (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onReschedule}
          className={primaryButton()}
        >
          Reschedule
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-9 rounded-lg border px-3 text-sm font-medium text-destructive transition-colors outline-none hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Cancel
        </button>
        <CopyLinkButton />
      </div>
    </>
  );
}

function CancelView({
  actionError,
  cancelling,
  onConfirm,
  onBack,
}: {
  actionError: string | null;
  cancelling: boolean;
  onConfirm: () => void;
  onBack: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">Cancel this appointment?</p>
      {actionError ? (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={cancelling}
          className="h-9 rounded-lg bg-destructive px-3 text-sm font-medium text-white transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-40"
        >
          {cancelling ? "Cancelling…" : "Cancel booking"}
        </button>
        <button type="button" onClick={onBack} className={secondaryButton()}>
          Keep it
        </button>
      </div>
    </div>
  );
}

export function BookingSelfService({
  appointment: initial,
  token,
}: {
  appointment: Appointment;
  token: string;
}) {
  const [appointment, setAppointment] = useState(initial);
  const [view, setView] = useState<"summary" | "reschedule" | "cancelling">(
    "summary",
  );
  const [success, setSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Pending appointments may still be settling; cancel and reschedule stay
  // offered and surface the server's retryable conflict if one is in flight.
  const actionable =
    appointment.status === "confirmed" || appointment.status === "pending";
  // Availability feeds the schedule-timezone label and the reschedule
  // picker; a cancelled appointment needs neither.
  const canReschedule =
    initial.status !== "cancelled" && initial.typeId !== null;
  const {
    availability,
    failure: availabilityFailure,
    loading: availabilityLoading,
    setAvailability,
    retry: retryAvailability,
  } = useSelfServiceAvailability(token, canReschedule);

  function cancel() {
    setCancelling(true);
    setActionError(null);
    client.booking
      .cancel({ token })
      .then((cancelledAppointment) => {
        setAppointment(cancelledAppointment);
        setView("summary");
        setSuccess("This appointment was cancelled.");
      })
      .catch((cause: unknown) => setActionError(actionErrorCopy(cause)))
      .finally(() => setCancelling(false));
  }

  function rescheduleDone(moved: Appointment) {
    setAppointment(moved);
    setView("summary");
    setSuccess(
      `Your appointment moved to ${formatRange(moved, availability?.timezone ?? null)}.`,
    );
  }

  return (
    <main className="light flex min-h-svh items-center justify-center bg-background p-4 text-foreground">
      <div className="w-full max-w-[420px] rounded-2xl border bg-background px-6 py-8 shadow-sheet">
        <div className="flex flex-col gap-4">
          <h1 className="text-lg font-semibold">Your appointment</h1>
          <AppointmentSummary
            appointment={appointment}
            timezone={availability?.timezone ?? null}
          />
          {view === "summary" ? (
            <SummaryActions
              actionable={actionable}
              success={success}
              actionError={actionError}
              onReschedule={() => {
                setSuccess(null);
                setActionError(null);
                setView("reschedule");
              }}
              onCancel={() => {
                setSuccess(null);
                setActionError(null);
                setView("cancelling");
              }}
            />
          ) : view === "reschedule" ? (
            <Reschedule
              token={token}
              typeId={appointment.typeId}
              availability={availability}
              failure={availabilityFailure}
              loading={availabilityLoading}
              onAvailability={setAvailability}
              onRetry={retryAvailability}
              onDone={rescheduleDone}
              onBack={() => setView("summary")}
            />
          ) : (
            <CancelView
              actionError={actionError}
              cancelling={cancelling}
              onConfirm={cancel}
              onBack={() => {
                setActionError(null);
                setView("summary");
              }}
            />
          )}
        </div>
      </div>
    </main>
  );
}
