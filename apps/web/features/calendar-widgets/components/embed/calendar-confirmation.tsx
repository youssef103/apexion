"use client";

import type {
  Appointment,
  BookingResult,
  CalendarWidgetFeatures,
} from "@systemcraft/shared";
import { Button } from "@systemcraft/design-system/components";
import {
  CalendarCheckIcon,
  ExternalLinkIcon,
  MapPinIcon,
  VideoIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { bookingSelfServiceUrl } from "@/features/appointments/booking";
import { RichTextContent } from "@/components/ui/rich-text/rich-text-content";
import { client } from "@/lib/orpc/client";
import { formatAppointmentRange } from "./format";

const PENDING_POLL_LIMIT = 5;
const PENDING_POLL_MS = 2_000;

/** The absolute manage link, or `null` when it can't be built. */
function manageLink(token: string): string | null {
  try {
    return bookingSelfServiceUrl(
      process.env["NEXT_PUBLIC_APP_URL"] ?? window.location.origin,
      token,
    );
  } catch {
    return null;
  }
}

function useSettledAppointment(result: BookingResult): Appointment {
  const [appointment, setAppointment] = useState(result.appointment);
  const [attempt, setAttempt] = useState(0);
  const token = result.token;

  // Meet conferences settle asynchronously; a bounded poll shows the final state.
  useEffect(() => {
    if (!token || appointment.status !== "pending") return;
    if (attempt >= PENDING_POLL_LIMIT) return;
    const timer = setTimeout(() => {
      client.booking
        .lookup({ token })
        .then(setAppointment)
        .catch(() => {})
        .finally(() => setAttempt((current) => current + 1));
    }, PENDING_POLL_MS);
    return () => clearTimeout(timer);
  }, [appointment.status, token, attempt]);

  return appointment;
}

function MeetingDetails({ appointment }: { appointment: Appointment }) {
  const t = useTranslations("calendarEmbed");
  if (appointment.meetingType === "in-place") {
    return appointment.location ? (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <MapPinIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">
          {t("confirmation.location", { location: appointment.location })}
        </span>
      </p>
    ) : null;
  }
  if (appointment.status === "confirmed" && appointment.googleMeetLink) {
    return (
      <a
        href={appointment.googleMeetLink}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 text-sm font-medium text-(--widget-accent) underline-offset-4 outline-none hover:underline focus-visible:underline"
      >
        <VideoIcon className="size-4 shrink-0" aria-hidden />
        {t("confirmation.joinCall")}
      </a>
    );
  }
  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <VideoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      {t("confirmation.callInInvite")}
    </p>
  );
}

export function CalendarConfirmation({
  result,
  features,
  confirmationMessage,
  onBookAnother,
}: {
  result: BookingResult;
  features: CalendarWidgetFeatures;
  /** The owner's custom copy; the translated default when empty. */
  confirmationMessage: string | null;
  onBookAnother: () => void;
}) {
  const t = useTranslations("calendarEmbed");
  const locale = useLocale();
  const appointment = useSettledAppointment(result);
  const manageUrl =
    features.manageLink && result.token && appointment.status !== "cancelled"
      ? manageLink(result.token)
      : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-(--widget-accent) text-(--widget-accent-foreground)">
          <CalendarCheckIcon className="size-5" aria-hidden />
        </span>
        <p className="text-base font-semibold">{t("confirmation.title")}</p>
        {confirmationMessage?.trim() ? (
          <RichTextContent
            html={confirmationMessage}
            className="text-center text-muted-foreground"
          />
        ) : (
          <p className="text-sm break-words text-muted-foreground">
            {t("confirmation.sentTo", { email: appointment.visitorEmail })}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2 rounded-xl px-3.5 py-3 ring-1 ring-foreground/10">
        <p className="text-sm font-medium break-words">
          {appointment.typeTitle}
        </p>
        <p className="text-xs text-muted-foreground">
          {formatAppointmentRange(locale, appointment.start, appointment.end)}{" "}
          {t("confirmation.yourTime")}
        </p>
        {appointment.status === "pending" ? (
          <p role="status" className="text-xs text-muted-foreground">
            {t("confirmation.pending")}
          </p>
        ) : null}
        {features.meetingDetails ? (
          <MeetingDetails appointment={appointment} />
        ) : null}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {manageUrl ? (
          <Button
            variant="outline"
            size="lg"
            className="flex-1"
            render={<a href={manageUrl} target="_blank" rel="noreferrer" />}
            nativeButton={false}
          >
            {t("confirmation.manage")}
            <ExternalLinkIcon aria-hidden />
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="lg"
          className="flex-1"
          onClick={onBookAnother}
        >
          {t("confirmation.bookAnother")}
        </Button>
      </div>
    </div>
  );
}
