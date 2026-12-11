import type {
  CalendarConnectionMeta,
  CalendarWidgetRecord,
  CalendarWidgetUpdate,
} from "@systemcraft/db";
import {
  normalizeCalendarWidgetFeatures,
  type CalendarWidgetCalendar,
  type CalendarWidgetFeatures,
  type CalendarWidgetSettings,
  type CalendarWidgetSummary,
  type CreateBookingInput,
  type PublicCalendarWidgetConfig,
  type SavedCalendarWidget,
} from "@systemcraft/shared";
import { richValueToHtml, sanitizeRichHtml } from "@/lib/rich-text/rich-text";

export function toCalendarWidgetSummary(
  record: CalendarWidgetRecord,
): CalendarWidgetSummary {
  return { id: record.id, name: record.name, mode: record.mode };
}

export function toCalendarWidgetCalendar(
  connection: CalendarConnectionMeta | null,
): CalendarWidgetCalendar {
  return {
    connected: connection !== null,
    provider: "google",
    name: connection?.calendarSummary ?? null,
  };
}

export function toCalendarWidgetSettings(
  record: CalendarWidgetRecord,
): CalendarWidgetSettings {
  return {
    mode: record.mode,
    position: record.position,
    color: record.color,
    provider: record.provider,
    calendarId: record.calendarId,
    title: record.title ?? "",
    buttonLabel: record.buttonLabel ?? "",
    confirmationMessage: record.confirmationMessage ?? "",
    features: normalizeCalendarWidgetFeatures(record.features),
    allowedDomains: [...record.allowedDomains],
  };
}

export function toSavedCalendarWidget(
  record: CalendarWidgetRecord,
  connection: CalendarConnectionMeta | null,
): SavedCalendarWidget {
  return {
    widget: toCalendarWidgetSummary(record),
    settings: toCalendarWidgetSettings(record),
    calendar: toCalendarWidgetCalendar(connection),
    snippetInstalledAt: record.snippetInstalledAt,
  };
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function toCalendarWidgetUpdate(
  settings: CalendarWidgetSettings,
): CalendarWidgetUpdate {
  return {
    mode: settings.mode,
    position: settings.position,
    color: settings.color,
    provider: settings.provider,
    calendarId: settings.calendarId,
    title: emptyToNull(settings.title),
    buttonLabel: emptyToNull(settings.buttonLabel),
    confirmationMessage: emptyToNull(sanitizeRichHtml(settings.confirmationMessage)),
    features: normalizeCalendarWidgetFeatures(settings.features),
    allowedDomains: [...new Set(settings.allowedDomains)],
  };
}

function blankToNull(value: string | null): string | null {
  return value && value.trim().length > 0 ? value : null;
}

export function toPublicCalendarWidgetConfig(
  record: CalendarWidgetRecord,
): PublicCalendarWidgetConfig {
  return {
    id: record.id,
    mode: record.mode,
    position: record.position,
    color: record.color,
    title: blankToNull(record.title),
    buttonLabel: blankToNull(record.buttonLabel),
    confirmationMessage: blankToNull(
      record.confirmationMessage === null
        ? null
        : richValueToHtml(record.confirmationMessage),
    ),
    features: normalizeCalendarWidgetFeatures(record.features),
  };
}

/** Drops what the widget doesn't offer, so a crafted request can't add it back. */
export function applyWidgetFeatures(
  booking: CreateBookingInput,
  features: CalendarWidgetFeatures,
): CreateBookingInput {
  if (features.notes) return booking;
  const stripped = { ...booking };
  delete stripped.notes;
  return stripped;
}

/** Leaves out what the widget doesn't show, so a crafted call can't read it from the result. */
export function applyWidgetResultFeatures<
  T extends {
    appointment: {
      location: string | null;
      googleMeetLink: string | null;
    };
    token?: string | undefined;
  },
>(result: T, features: CalendarWidgetFeatures): T {
  const next = { ...result };
  if (!features.manageLink) delete next.token;
  if (!features.meetingDetails) {
    next.appointment = {
      ...next.appointment,
      location: null,
      googleMeetLink: null,
    };
  }
  return next;
}
